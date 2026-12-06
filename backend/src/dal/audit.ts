import crypto from "node:crypto";
import type { Db } from "mongodb";
import { asBuffer, getDbConnection, getNextSequence } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { Principal } from "./types";

export interface AuditInput {
  action: string;
  entityType: string;
  entityId: string;
  caseId?: string | null;
  outcome: "success" | "denied" | "failure";
  afterHours?: boolean;
  metadata?: Record<string, string | number | boolean | null>;
}

const GENESIS_HASH = Buffer.alloc(32, 0);

function computeAuditHash(
  prevHash: Buffer,
  payload: {
    at: number;
    actorType: string;
    actorId: string | null;
    action: string;
    entityType: string;
    entityId: string;
    caseId: string | null;
    outcome: string;
    requestId: string;
    afterHours: number;
    metadata: string;
  },
): Buffer {
  const h = crypto.createHash("sha256");
  h.update(prevHash);
  h.update(
    JSON.stringify([
      payload.at,
      payload.actorType,
      payload.actorId,
      payload.action,
      payload.entityType,
      payload.entityId,
      payload.caseId,
      payload.outcome,
      payload.requestId,
      payload.afterHours,
      payload.metadata,
    ]),
    "utf8",
  );
  return h.digest();
}

export async function writeAuditInTx(
  principal: Principal,
  db: Db,
  input: AuditInput,
): Promise<void> {
  const { auditLog } = getCollections(db);
  const at = Date.now();
  const actorType = principal.kind;
  const actorId =
    principal.kind === "member"
      ? principal.accountId
      : principal.kind === "staff"
        ? principal.staffId
        : principal.kind === "system"
          ? principal.job
          : null;
  const ipHash = "ipHash" in principal ? principal.ipHash ?? null : null;
  const afterHoursInt = input.afterHours ? 1 : 0;
  const metadataJson = JSON.stringify(input.metadata ?? {});

  const latest = await auditLog
    .find({}, { sort: { id: -1 }, limit: 1, projection: { hash: 1 } })
    .next();

  const prevHash = latest?.hash ? asBuffer(latest.hash) : GENESIS_HASH;
  const hash = computeAuditHash(prevHash, {
    at,
    actorType,
    actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    caseId: input.caseId ?? null,
    outcome: input.outcome,
    requestId: principal.requestId,
    afterHours: afterHoursInt,
    metadata: metadataJson,
  });

  const nextId = await getNextSequence(db, "audit_log");
  await auditLog.insertOne({
    _id: nextId,
    id: nextId,
    at,
    actorType,
    actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    caseId: input.caseId ?? null,
    outcome: input.outcome,
    ipHash,
    requestId: principal.requestId,
    afterHours: afterHoursInt,
    metadata: metadataJson,
    prevHash,
    hash,
  });
}

export async function writeAudit(
  principal: Principal,
  input: AuditInput,
  dbOverride?: Db,
): Promise<void> {
  const db = dbOverride ?? (await getDbConnection()).db;
  await writeAuditInTx(principal, db, input);
}

export async function verifyAuditChain(
  _principal: Principal,
  dbOverride?: Db,
): Promise<{ valid: boolean; count: number; brokenAtId?: number }> {
  const db = dbOverride ?? (await getDbConnection()).db;
  const { auditLog } = getCollections(db);
  const rows = await auditLog.findAll({}, { sort: { id: 1 } });
  let expectedPrev: Buffer = GENESIS_HASH;

  for (const row of rows) {
    const rowPrev = asBuffer(row.prevHash);
    const rowHash = asBuffer(row.hash);
    if (!rowPrev.equals(expectedPrev)) {
      return { valid: false, count: rows.length, brokenAtId: row.id };
    }
    const recomputed = computeAuditHash(rowPrev, {
      at: row.at,
      actorType: row.actorType,
      actorId: row.actorId,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      caseId: row.caseId,
      outcome: row.outcome,
      requestId: row.requestId,
      afterHours: row.afterHours,
      metadata: row.metadata,
    });
    if (!rowHash.equals(recomputed)) {
      return { valid: false, count: rows.length, brokenAtId: row.id };
    }
    expectedPrev = rowHash;
  }
  return { valid: true, count: rows.length };
}
