import crypto from "node:crypto";
import { desc } from "drizzle-orm";
import { auditLog } from "@/server/db/schema";
import { getDbConnection, type AppDb } from "@/server/db/client";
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

export function writeAuditInTx(
  principal: Principal,
  db: AppDb,
  input: AuditInput,
): void {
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

  const latest = db
    .select({ hash: auditLog.hash })
    .from(auditLog)
    .orderBy(desc(auditLog.id))
    .limit(1)
    .get();

  const prevHash = latest?.hash ?? GENESIS_HASH;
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

  db.insert(auditLog)
    .values({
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
    })
    .run();
}

export function writeAudit(
  principal: Principal,
  input: AuditInput,
  dbOverride?: AppDb,
): void {
  const db = dbOverride ?? getDbConnection().db;
  writeAuditInTx(principal, db, input);
}

export function verifyAuditChain(
  _principal: Principal,
  dbOverride?: AppDb,
): { valid: boolean; count: number; brokenAtId?: number } {
  const db = dbOverride ?? getDbConnection().db;
  const rows = db.select().from(auditLog).orderBy(auditLog.id).all();
  let expectedPrev: Buffer = GENESIS_HASH;
  for (const row of rows) {
    if (!row.prevHash.equals(expectedPrev)) {
      return { valid: false, count: rows.length, brokenAtId: row.id };
    }
    const recomputed = computeAuditHash(row.prevHash, {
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
    if (!row.hash.equals(recomputed)) {
      return { valid: false, count: rows.length, brokenAtId: row.id };
    }
    expectedPrev = row.hash;
  }
  return { valid: true, count: rows.length };
}
