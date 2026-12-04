import { and, eq, sql } from "drizzle-orm";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  cases,
  caseTransitions,
  docSequences,
  paymentLedgerEntries,
  plans,
  refunds,
} from "@/server/db/schema";
import type {
  LedgerEntry,
  LedgerStatus,
  PaymentMode,
  RecordReceiptInput,
  RecordRefundInput,
  RefundRecord,
} from "@/server/payments/types";
import {
  containsProhibitedFinancialPattern,
  generateId,
} from "@/server/services/crypto";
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

function nextSequenceNumberInTx(
  db: AppDb,
  kind: "receipt" | "invoice" | "credit_note",
  nowMs: number,
): string {
  const fy = getFiscalYearCode(nowMs);
  db.insert(docSequences)
    .values({ kind, fy, nextNo: 1 })
    .onConflictDoUpdate({
      target: [docSequences.kind, docSequences.fy],
      set: { nextNo: sql`${docSequences.nextNo} + 1` },
    })
    .run();
  const row = db
    .select({ nextNo: docSequences.nextNo })
    .from(docSequences)
    .where(and(eq(docSequences.kind, kind), eq(docSequences.fy, fy)))
    .get()!;
  const prefix =
    kind === "receipt" ? "LP-REC" : kind === "invoice" ? "LP-INV" : "LP-CN";
  return `${prefix}-${fy}-${String(row.nextNo).padStart(5, "0")}`;
}

function validateLedgerFreeText(label: string, value: string | null | undefined): void {
  if (!value) return;
  if (containsProhibitedFinancialPattern(value)) {
    throw new ValidationError(
      `${label} must not contain a UPI ID, bank account number, IFSC, or card number`,
    );
  }
}

function validateTransactionRef(mode: PaymentMode, ref: string | null | undefined): string | null {
  if (mode === "cash") {
    if (!ref) return null;
    if (!/^[A-Za-z0-9]{6,30}$/.test(ref)) {
      throw new ValidationError("Transaction reference must be 6-30 alphanumeric characters");
    }
    return ref;
  }
  if (!ref || !/^[A-Za-z0-9]{6,30}$/.test(ref)) {
    throw new ValidationError(
      "Non-cash ledger entries require a 6-30 character alphanumeric UTR/reference (never a UPI ID or bank account)",
    );
  }
  return ref;
}

function mapLedgerRow(r: typeof paymentLedgerEntries.$inferSelect): LedgerEntry {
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

function mapRefundRow(r: typeof refunds.$inferSelect): RefundRecord {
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

export function recordLedgerReceiptDal(
  principal: StaffPrincipal,
  input: RecordReceiptInput,
  options: { db?: AppDb; now?: number } = {},
): LedgerEntry {
  assertStaffPermission(principal, "P14");
  const db = options.db ?? getDbConnection().db;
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

  return db.transaction(() => {
    const caseRow = db
      .select({ id: cases.id, state: cases.state })
      .from(cases)
      .where(eq(cases.id, input.caseId))
      .get();
    if (!caseRow) throw new NotFoundError("Case not found");

    const planRow = db
      .select()
      .from(plans)
      .where(eq(plans.id, input.planId))
      .get();
    if (!planRow) throw new NotFoundError("Plan not found");

    if (
      input.amountPaise !== planRow.pricePaise &&
      (!input.amountOverrideReason || input.amountOverrideReason.trim().length < 5)
    ) {
      throw new ValidationError(
        "amount_override_reason is required when amount differs from plan price",
      );
    }

    const entryId = generateId();
    const receiptNo = nextSequenceNumberInTx(db, "receipt", now);

    db.insert(paymentLedgerEntries)
      .values({
        id: entryId,
        caseId: input.caseId,
        planId: input.planId,
        amountPaise: input.amountPaise,
        mode: input.mode,
        transactionRef: txRef,
        receivedOn: input.receivedOn,
        status: "recorded",
        recordedBy: principal.staffId,
        recordedAt: now,
        receiptNo,
        notes: input.notes ?? null,
        amountOverrideReason: input.amountOverrideReason ?? null,
      })
      .run();

    writeAuditInTx(principal, db, {
      action: "ledger.record",
      entityType: "payment_ledger_entry",
      entityId: entryId,
      caseId: input.caseId,
      outcome: "success",
      metadata: { mode: input.mode, amountPaise: input.amountPaise },
    });

    const created = db
      .select()
      .from(paymentLedgerEntries)
      .where(eq(paymentLedgerEntries.id, entryId))
      .get()!;
    return mapLedgerRow(created);
  });
}

export function verifyLedgerReceiptDal(
  principal: StaffPrincipal,
  entryId: string,
  options: { db?: AppDb; now?: number } = {},
): LedgerEntry {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  return db.transaction(() => {
    const existing = db
      .select()
      .from(paymentLedgerEntries)
      .where(eq(paymentLedgerEntries.id, entryId))
      .get();
    if (!existing) throw new NotFoundError("Ledger entry not found");

    assertStaffPermission(principal, "P15", {
      recordedBy: existing.recordedBy,
    });

    if (existing.status !== "recorded") {
      throw new ConflictError("Only recorded ledger entries can be verified");
    }

    db.update(paymentLedgerEntries)
      .set({
        status: "verified",
        verifiedBy: principal.staffId,
        verifiedAt: now,
      })
      .where(eq(paymentLedgerEntries.id, entryId))
      .run();

    // T12: If case is PaymentPending, automatically move to PaymentConfirmed
    const caseRow = db
      .select()
      .from(cases)
      .where(eq(cases.id, existing.caseId))
      .get();
    if (caseRow && caseRow.state === "PaymentPending") {
      db.update(cases)
        .set({
          state: "PaymentConfirmed",
          planId: existing.planId,
          version: caseRow.version + 1,
          updatedAt: now,
        })
        .where(and(eq(cases.id, caseRow.id), eq(cases.version, caseRow.version)))
        .run();

      db.insert(caseTransitions)
        .values({
          id: generateId(),
          caseId: caseRow.id,
          transitionId: "T12",
          fromState: "PaymentPending",
          toState: "PaymentConfirmed",
          actorType: "staff",
          actorId: principal.staffId,
          reasonCode: "ledger_verified",
          requestId: principal.requestId,
          createdAt: now,
        })
        .run();
    }

    writeAuditInTx(principal, db, {
      action: "ledger.verify",
      entityType: "payment_ledger_entry",
      entityId: entryId,
      caseId: existing.caseId,
      outcome: "success",
    });

    const updated = db
      .select()
      .from(paymentLedgerEntries)
      .where(eq(paymentLedgerEntries.id, entryId))
      .get()!;
    return mapLedgerRow(updated);
  });
}

export function requestLedgerVoidDal(
  principal: StaffPrincipal,
  entryId: string,
  reason: string,
  options: { db?: AppDb; now?: number } = {},
): LedgerEntry {
  assertStaffPermission(principal, "P17");
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new ValidationError("Non-empty void_reason is required");
  }
  validateLedgerFreeText("void_reason", trimmed);

  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  return db.transaction(() => {
    const existing = db
      .select()
      .from(paymentLedgerEntries)
      .where(eq(paymentLedgerEntries.id, entryId))
      .get();
    if (!existing) throw new NotFoundError("Ledger entry not found");
    if (existing.status === "voided") {
      throw new ConflictError("Ledger entry is already voided");
    }

    if (existing.status === "recorded") {
      // Unverified entry can be marked voided with reason + voided_by; verified requires second-person verifyVoid
      db.update(paymentLedgerEntries)
        .set({
          status: "voided",
          voidReason: trimmed,
          voidedBy: principal.staffId,
          voidedAt: now,
        })
        .where(eq(paymentLedgerEntries.id, entryId))
        .run();
    } else {
      // Verified entry: record void request first; status transitions only on second-person verifyLedgerVoidDal
      db.update(paymentLedgerEntries)
        .set({
          voidReason: trimmed,
          voidedBy: principal.staffId,
          voidedAt: now,
        })
        .where(eq(paymentLedgerEntries.id, entryId))
        .run();
    }

    writeAuditInTx(principal, db, {
      action: "ledger.void_requested",
      entityType: "payment_ledger_entry",
      entityId: entryId,
      caseId: existing.caseId,
      outcome: "success",
    });

    return mapLedgerRow(
      db
        .select()
        .from(paymentLedgerEntries)
        .where(eq(paymentLedgerEntries.id, entryId))
        .get()!,
    );
  });
}

export function verifyLedgerVoidDal(
  principal: StaffPrincipal,
  entryId: string,
  options: { db?: AppDb; now?: number } = {},
): LedgerEntry {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  return db.transaction(() => {
    const existing = db
      .select()
      .from(paymentLedgerEntries)
      .where(eq(paymentLedgerEntries.id, entryId))
      .get();
    if (!existing) throw new NotFoundError("Ledger entry not found");

    assertStaffPermission(principal, "P17", {
      recordedBy: existing.voidedBy,
    });

    if (existing.status !== "verified" || !existing.voidedBy || !existing.voidReason) {
      throw new ConflictError("Ledger entry does not have a pending void request");
    }

    db.update(paymentLedgerEntries)
      .set({
        status: "voided",
        voidVerifiedBy: principal.staffId,
        voidVerifiedAt: now,
      })
      .where(eq(paymentLedgerEntries.id, entryId))
      .run();

    writeAuditInTx(principal, db, {
      action: "ledger.void_verified",
      entityType: "payment_ledger_entry",
      entityId: entryId,
      caseId: existing.caseId,
      outcome: "success",
    });

    return mapLedgerRow(
      db
        .select()
        .from(paymentLedgerEntries)
        .where(eq(paymentLedgerEntries.id, entryId))
        .get()!,
    );
  });
}

export function recordRefundDal(
  principal: StaffPrincipal,
  input: RecordRefundInput,
  options: { db?: AppDb; now?: number } = {},
): RefundRecord {
  assertStaffPermission(principal, "P17");
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new ValidationError("Refund amount must be positive integer paise");
  }
  if (!input.reason.trim()) {
    throw new ValidationError("Refund reason is required");
  }
  validateLedgerFreeText("reason", input.reason);
  const txRef = validateTransactionRef(input.mode, input.transactionRef);

  return db.transaction(() => {
    const entry = db
      .select()
      .from(paymentLedgerEntries)
      .where(eq(paymentLedgerEntries.id, input.ledgerEntryId))
      .get();
    if (!entry) throw new NotFoundError("Ledger entry not found");
    if (entry.status !== "verified") {
      throw new ConflictError("Refunds can only reference a verified ledger entry");
    }

    const refundId = generateId();
    const creditNoteNo = nextSequenceNumberInTx(db, "credit_note", now);

    db.insert(refunds)
      .values({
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
        creditNoteNo,
      })
      .run();

    writeAuditInTx(principal, db, {
      action: "ledger.refund_recorded",
      entityType: "refund",
      entityId: refundId,
      caseId: entry.caseId,
      outcome: "success",
    });

    return mapRefundRow(
      db.select().from(refunds).where(eq(refunds.id, refundId)).get()!,
    );
  });
}

export function verifyRefundDal(
  principal: StaffPrincipal,
  refundId: string,
  options: { db?: AppDb; now?: number } = {},
): RefundRecord {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  return db.transaction(() => {
    const existing = db
      .select()
      .from(refunds)
      .where(eq(refunds.id, refundId))
      .get();
    if (!existing) throw new NotFoundError("Refund not found");

    assertStaffPermission(principal, "P17", {
      recordedBy: existing.recordedBy,
    });

    if (existing.status !== "recorded") {
      throw new ConflictError("Only recorded refunds can be verified");
    }

    db.update(refunds)
      .set({
        status: "verified",
        verifiedBy: principal.staffId,
        verifiedAt: now,
      })
      .where(eq(refunds.id, refundId))
      .run();

    writeAuditInTx(principal, db, {
      action: "ledger.refund_verified",
      entityType: "refund",
      entityId: refundId,
      outcome: "success",
    });

    return mapRefundRow(
      db.select().from(refunds).where(eq(refunds.id, refundId)).get()!,
    );
  });
}

export function hasVerifiedPaymentDal(
  principal: Principal,
  caseId: string,
  options: { db?: AppDb } = {},
): boolean {
  if (principal.kind === "staff") {
    const caseRow = (options.db ?? getDbConnection().db)
      .select({ assignedDeskId: cases.assignedDeskId })
      .from(cases)
      .where(eq(cases.id, caseId))
      .get();
    assertStaffPermission(principal, "P16", {
      assignedDeskId: caseRow?.assignedDeskId,
    });
  } else if (principal.kind !== "system") {
    throw new ForbiddenError("Staff or system principal required");
  }

  const db = options.db ?? getDbConnection().db;
  const verified = db
    .select({ id: paymentLedgerEntries.id })
    .from(paymentLedgerEntries)
    .where(
      and(
        eq(paymentLedgerEntries.caseId, caseId),
        eq(paymentLedgerEntries.status, "verified"),
      ),
    )
    .limit(1)
    .get();
  return Boolean(verified);
}
