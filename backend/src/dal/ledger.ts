import type { Db } from "mongodb";
import { getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { PaymentLedgerEntryDoc, RefundDoc } from "@/db/types";
import type {
  LedgerEntry,
  LedgerStatus,
  PaymentMode,
  RecordReceiptInput,
  RecordRefundInput,
  RefundRecord,
} from "@/payments/types";
import {
  containsProhibitedFinancialPattern,
  generateId,
} from "@/services/crypto";
import { writeAuditInTx } from "./audit";
import { assertStaffPermission } from "./permissions";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type Principal,
  type StaffPrincipal,
} from "./types";

function getFiscalYearCode(nowMs: number): string {
  const ist = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const fyStart = month >= 4 ? year : year - 1;
  return `FY${String(fyStart % 100).padStart(2, "0")}-${String((fyStart + 1) % 100).padStart(2, "0")}`;
}

async function nextSequenceNumberInTx(
  db: Db,
  kind: "receipt" | "invoice" | "credit_note",
  nowMs: number,
): Promise<string> {
  const cols = getCollections(db);
  const fy = getFiscalYearCode(nowMs);
  const row = await cols.docSequences.findOneAndUpdate(
    { kind, fy },
    {
      $setOnInsert: { _id: `${kind}:${fy}`, kind, fy },
      $inc: { nextNo: 1 },
    },
    { upsert: true, returnDocument: "after" },
  );
  const nextNo = row?.nextNo ?? 1;
  const prefix =
    kind === "receipt" ? "LP-REC" : kind === "invoice" ? "LP-INV" : "LP-CN";
  return `${prefix}-${fy}-${String(nextNo).padStart(5, "0")}`;
}

function validateLedgerFreeText(label: string, value: string | null | undefined): void {
  if (!value) return;
  if (containsProhibitedFinancialPattern(value)) {
    throw new ValidationError(
      `${label} must not contain a UPI ID, bank account number, IFSC, or card number`,
    );
  }
}

function validateTransactionRef(_mode: PaymentMode, ref: string | null | undefined): string | null {
  const trimmed = ref?.trim() ?? "";
  if (!trimmed) return null;
  if (
    trimmed.includes("@") ||
    /upi:\/\//i.test(trimmed) ||
    /[A-Za-z]{4}0[A-Za-z0-9]{6}/.test(trimmed) ||
    /\d{16}/.test(trimmed)
  ) {
    throw new ValidationError(
      "Transaction reference must not contain a UPI ID, IFSC, or card number",
    );
  }
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(trimmed)) {
    throw new ValidationError("Transaction reference must be 3-40 alphanumeric characters");
  }
  return trimmed;
}

function mapLedgerRow(r: PaymentLedgerEntryDoc): LedgerEntry {
  return {
    id: r.id,
    caseId: r.caseId,
    planId: r.planId,
    amountPaise: r.amountPaise,
    mode: r.mode as PaymentMode,
    transactionRef: r.transactionRef,
    receivedOn: r.receivedOn,
    status: r.status as LedgerStatus,
    recordedBy: r.recordedBy,
    recordedAt: r.recordedAt,
    verifiedBy: r.verifiedBy,
    verifiedAt: r.verifiedAt,
    receiptNo: r.receiptNo,
    notes: r.notes,
    voidReason: r.voidReason,
    voidedBy: r.voidedBy,
    voidedAt: r.voidedAt,
    voidVerifiedBy: r.voidVerifiedBy,
    voidVerifiedAt: r.voidVerifiedAt,
    amountOverrideReason: r.amountOverrideReason,
  };
}

function mapRefundRow(r: RefundDoc): RefundRecord {
  return {
    id: r.id,
    ledgerEntryId: r.ledgerEntryId,
    amountPaise: r.amountPaise,
    mode: r.mode as PaymentMode,
    transactionRef: r.transactionRef,
    reason: r.reason,
    refundedOn: r.refundedOn,
    status: r.status as LedgerStatus,
    recordedBy: r.recordedBy,
    recordedAt: r.recordedAt,
    verifiedBy: r.verifiedBy,
    verifiedAt: r.verifiedAt,
    voidReason: r.voidReason,
    voidedBy: r.voidedBy,
    voidedAt: r.voidedAt,
    voidVerifiedBy: r.voidVerifiedBy,
    voidVerifiedAt: r.voidVerifiedAt,
    creditNoteNo: r.creditNoteNo,
  };
}

export async function recordLedgerReceiptDal(
  principal: StaffPrincipal,
  input: RecordReceiptInput,
  options: { db?: Db; now?: number } = {},
): Promise<LedgerEntry> {
  assertStaffPermission(principal, "P14");
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new ValidationError("Amount must be positive integer paise");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn)) {
    throw new ValidationError("receivedOn must be YYYY-MM-DD");
  }

  const txRef = validateTransactionRef(input.mode, input.transactionRef);
  validateLedgerFreeText("notes", input.notes);
  validateLedgerFreeText("amount_override_reason", input.amountOverrideReason);

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const caseRow = await txCols.cases.findOne(
      { id: input.caseId },
      { projection: { id: 1, state: 1, planId: 1, version: 1 } },
    );
    if (!caseRow) throw new NotFoundError("Case not found");

    const resolvedPlanId = input.planId?.trim() || caseRow.planId || "custom";

    const entryId = generateId();
    const receiptNo = await nextSequenceNumberInTx(txDb, "receipt", now);

    try {
      await txCols.paymentLedgerEntries.insertOne({
        _id: entryId,
        id: entryId,
        caseId: input.caseId,
        planId: resolvedPlanId,
        amountPaise: input.amountPaise,
        mode: input.mode,
        transactionRef: txRef,
        receivedOn: input.receivedOn,
        status: "verified",
        recordedBy: principal.staffId,
        recordedAt: now,
        verifiedBy: principal.staffId,
        verifiedAt: now,
        receiptNo,
        notes: input.notes ?? null,
        voidReason: null,
        voidedBy: null,
        voidedAt: null,
        voidVerifiedBy: null,
        voidVerifiedAt: null,
        amountOverrideReason: input.amountOverrideReason ?? null,
      });
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: number }).code === 11000
      ) {
        throw new ConflictError("Duplicate transaction reference for this payment mode");
      }
      throw err;
    }

    const nonVoided = await txCols.paymentLedgerEntries.findAll(
      { caseId: input.caseId, status: { $ne: "voided" } },
      { projection: { amountPaise: 1 } },
    );
    const totalPaidPaise = nonVoided.reduce((sum, r) => sum + r.amountPaise, 0);
    if (caseRow.state === "PaymentPending") {
      await txCols.cases.updateOne(
        { id: input.caseId },
        {
          $set: {
            state: "PaymentConfirmed",
            planId: resolvedPlanId,
            amountPaidPaise: totalPaidPaise,
            version: (caseRow.version ?? 0) + 1,
            updatedAt: now,
          },
        },
      );
      const tId = generateId();
      await txCols.caseTransitions.insertOne({
        _id: tId,
        id: tId,
        caseId: caseRow.id,
        transitionId: "T12",
        fromState: "PaymentPending",
        toState: "PaymentConfirmed",
        closedOutcome: null,
        actorType: "staff",
        actorId: principal.staffId,
        reasonCode: "payment_verified",
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      });
    } else {
      await txCols.cases.updateOne(
        { id: input.caseId },
        { $set: { amountPaidPaise: totalPaidPaise, updatedAt: now } },
      );
    }

    await writeAuditInTx(principal, txDb, {
      action: "ledger.record",
      entityType: "payment_ledger_entry",
      entityId: entryId,
      caseId: input.caseId,
      outcome: "success",
      metadata: { mode: input.mode, amountPaise: input.amountPaise },
    });

    const created = await txCols.paymentLedgerEntries.findOne({ id: entryId });
    return mapLedgerRow(created!);
  }, db);
}

export async function verifyLedgerReceiptDal(
  principal: StaffPrincipal,
  entryId: string,
  options: { db?: Db; now?: number } = {},
): Promise<LedgerEntry> {
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const existing = await txCols.paymentLedgerEntries.findOne({ id: entryId });
    if (!existing) throw new NotFoundError("Ledger entry not found");

    assertStaffPermission(principal, "P15");

    if (existing.status === "verified") {
      return mapLedgerRow(existing);
    }
    if (existing.status !== "recorded") {
      throw new ConflictError("Only recorded ledger entries can be verified");
    }

    await txCols.paymentLedgerEntries.updateOne(
      { id: entryId },
      {
        $set: {
          status: "verified",
          verifiedBy: principal.staffId,
          verifiedAt: now,
        },
      },
    );

    const caseRow = await txCols.cases.findOne({ id: existing.caseId });
    if (caseRow && caseRow.state === "PaymentPending") {
      await txCols.cases.updateOne(
        { id: caseRow.id, version: caseRow.version },
        {
          $set: {
            state: "PaymentConfirmed",
            planId: existing.planId,
            version: caseRow.version + 1,
            updatedAt: now,
          },
        },
      );

      const tId = generateId();
      await txCols.caseTransitions.insertOne({
        _id: tId,
        id: tId,
        caseId: caseRow.id,
        transitionId: "T12",
        fromState: "PaymentPending",
        toState: "PaymentConfirmed",
        closedOutcome: null,
        actorType: "staff",
        actorId: principal.staffId,
        reasonCode: "ledger_verified",
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      });
    }

    await writeAuditInTx(principal, txDb, {
      action: "ledger.verify",
      entityType: "payment_ledger_entry",
      entityId: entryId,
      caseId: existing.caseId,
      outcome: "success",
    });

    const updated = await txCols.paymentLedgerEntries.findOne({ id: entryId });
    return mapLedgerRow(updated!);
  }, db);
}

export async function requestLedgerVoidDal(
  principal: StaffPrincipal,
  entryId: string,
  reason: string,
  options: { db?: Db; now?: number } = {},
): Promise<LedgerEntry> {
  assertStaffPermission(principal, "P17");
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new ValidationError("Non-empty void_reason is required");
  }
  validateLedgerFreeText("void_reason", trimmed);

  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const existing = await txCols.paymentLedgerEntries.findOne({ id: entryId });
    if (!existing) throw new NotFoundError("Ledger entry not found");
    if (existing.status === "voided") {
      throw new ConflictError("Ledger entry is already voided");
    }

    await txCols.paymentLedgerEntries.updateOne(
      { id: entryId },
      {
        $set: {
          status: "voided",
          voidReason: trimmed,
          voidedBy: principal.staffId,
          voidedAt: now,
          voidVerifiedBy: principal.staffId,
          voidVerifiedAt: now,
        },
      },
    );

    const remaining = await txCols.paymentLedgerEntries.findAll(
      { caseId: existing.caseId, status: { $ne: "voided" } },
      { projection: { amountPaise: 1 } },
    );
    const totalPaidPaise = remaining.reduce((sum, r) => sum + r.amountPaise, 0);
    await txCols.cases.updateOne(
      { id: existing.caseId },
      { $set: { amountPaidPaise: totalPaidPaise, updatedAt: now } },
    );

    await writeAuditInTx(principal, txDb, {
      action: "ledger.void_requested",
      entityType: "payment_ledger_entry",
      entityId: entryId,
      caseId: existing.caseId,
      outcome: "success",
    });

    const updated = await txCols.paymentLedgerEntries.findOne({ id: entryId });
    return mapLedgerRow(updated!);
  }, db);
}

export async function verifyLedgerVoidDal(
  principal: StaffPrincipal,
  entryId: string,
  options: { db?: Db; now?: number } = {},
): Promise<LedgerEntry> {
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const existing = await txCols.paymentLedgerEntries.findOne({ id: entryId });
    if (!existing) throw new NotFoundError("Ledger entry not found");

    assertStaffPermission(principal, "P17");

    if (existing.status === "voided") {
      throw new ConflictError("Ledger entry is already voided");
    }
    if (!existing.voidedBy || !existing.voidReason) {
      throw new ConflictError("Ledger entry does not have a pending void request");
    }

    await txCols.paymentLedgerEntries.updateOne(
      { id: entryId },
      {
        $set: {
          status: "voided",
          voidVerifiedBy: principal.staffId,
          voidVerifiedAt: now,
        },
      },
    );

    await writeAuditInTx(principal, txDb, {
      action: "ledger.void_verified",
      entityType: "payment_ledger_entry",
      entityId: entryId,
      caseId: existing.caseId,
      outcome: "success",
    });

    const updated = await txCols.paymentLedgerEntries.findOne({ id: entryId });
    return mapLedgerRow(updated!);
  }, db);
}

export async function recordRefundDal(
  principal: StaffPrincipal,
  input: RecordRefundInput,
  options: { db?: Db; now?: number } = {},
): Promise<RefundRecord> {
  assertStaffPermission(principal, "P17");
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new ValidationError("Refund amount must be positive integer paise");
  }
  if (!input.reason.trim()) {
    throw new ValidationError("Refund reason is required");
  }
  validateLedgerFreeText("reason", input.reason);
  const txRef = validateTransactionRef(input.mode, input.transactionRef);

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const entry = await txCols.paymentLedgerEntries.findOne({ id: input.ledgerEntryId });
    if (!entry) throw new NotFoundError("Ledger entry not found");
    if (entry.status !== "verified") {
      throw new ConflictError("Refunds can only reference a verified ledger entry");
    }

    const refundId = generateId();
    const creditNoteNo = await nextSequenceNumberInTx(txDb, "credit_note", now);

    await txCols.refunds.insertOne({
      _id: refundId,
      id: refundId,
      ledgerEntryId: input.ledgerEntryId,
      amountPaise: input.amountPaise,
      mode: input.mode,
      transactionRef: txRef,
      reason: input.reason.trim(),
      refundedOn: input.refundedOn,
      status: "recorded",
      recordedBy: principal.staffId,
      recordedAt: now,
      verifiedBy: null,
      verifiedAt: null,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      voidVerifiedBy: null,
      voidVerifiedAt: null,
      creditNoteNo,
    });

    await writeAuditInTx(principal, txDb, {
      action: "ledger.refund_recorded",
      entityType: "refund",
      entityId: refundId,
      caseId: entry.caseId,
      outcome: "success",
    });

    const created = await txCols.refunds.findOne({ id: refundId });
    return mapRefundRow(created!);
  }, db);
}

export async function verifyRefundDal(
  principal: StaffPrincipal,
  refundId: string,
  options: { db?: Db; now?: number } = {},
): Promise<RefundRecord> {
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const existing = await txCols.refunds.findOne({ id: refundId });
    if (!existing) throw new NotFoundError("Refund not found");

    assertStaffPermission(principal, "P17");

    if (existing.status !== "recorded") {
      throw new ConflictError("Only recorded refunds can be verified");
    }

    await txCols.refunds.updateOne(
      { id: refundId },
      {
        $set: {
          status: "verified",
          verifiedBy: principal.staffId,
          verifiedAt: now,
        },
      },
    );

    await writeAuditInTx(principal, txDb, {
      action: "ledger.refund_verified",
      entityType: "refund",
      entityId: refundId,
      outcome: "success",
    });

    const updated = await txCols.refunds.findOne({ id: refundId });
    return mapRefundRow(updated!);
  }, db);
}

export async function hasVerifiedPaymentDal(
  principal: Principal,
  caseId: string,
  options: { db?: Db } = {},
): Promise<boolean> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);

  if (principal.kind === "staff") {
    const caseRow = await cols.cases.findOne(
      { id: caseId },
      { projection: { assignedDeskId: 1 } },
    );
    assertStaffPermission(principal, "P16", {
      assignedDeskId: caseRow?.assignedDeskId,
    });
  } else if (principal.kind !== "system") {
    throw new ForbiddenError("Staff or system principal required");
  }

  const verified = await cols.paymentLedgerEntries.findOne(
    { caseId, status: "verified" },
    { projection: { id: 1 } },
  );
  return Boolean(verified);
}
