import type { Principal, StaffPrincipal } from "@/dal/types";

export type PaymentMode = "upi" | "bank_transfer" | "cash";
export type LedgerStatus = "recorded" | "verified" | "voided";

export interface LedgerEntry {
  id: string;
  caseId: string;
  planId: string;
  amountPaise: number;
  mode: PaymentMode;
  transactionRef: string | null;
  receivedOn: string;
  status: LedgerStatus;
  recordedBy: string;
  recordedAt: number;
  verifiedBy: string | null;
  verifiedAt: number | null;
  receiptNo: string | null;
  notes: string | null;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: number | null;
  voidVerifiedBy: string | null;
  voidVerifiedAt: number | null;
  amountOverrideReason: string | null;
}

export interface RefundRecord {
  id: string;
  ledgerEntryId: string;
  amountPaise: number;
  mode: PaymentMode;
  transactionRef: string | null;
  reason: string;
  refundedOn: string;
  status: LedgerStatus;
  recordedBy: string;
  recordedAt: number;
  verifiedBy: string | null;
  verifiedAt: number | null;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: number | null;
  voidVerifiedBy: string | null;
  voidVerifiedAt: number | null;
  creditNoteNo: string | null;
}

export interface RecordReceiptInput {
  caseId: string;
  planId?: string | null;
  amountPaise: number;
  mode: PaymentMode;
  transactionRef?: string | null;
  receivedOn: string;
  notes?: string | null;
  amountOverrideReason?: string | null;
}

export interface RecordRefundInput {
  ledgerEntryId: string;
  amountPaise: number;
  mode: PaymentMode;
  transactionRef?: string | null;
  reason: string;
  refundedOn: string;
}

export interface PaymentProvider {
  readonly kind: "manual_offsite_ledger";
  recordReceipt(principal: StaffPrincipal, input: RecordReceiptInput): Promise<LedgerEntry>;
  verifyReceipt(principal: StaffPrincipal, entryId: string): Promise<LedgerEntry>;
  requestVoid(principal: StaffPrincipal, entryId: string, reason: string): Promise<LedgerEntry>;
  verifyVoid(principal: StaffPrincipal, entryId: string): Promise<LedgerEntry>;
  recordRefund(principal: StaffPrincipal, input: RecordRefundInput): Promise<RefundRecord>;
  verifyRefund(principal: StaffPrincipal, refundId: string): Promise<RefundRecord>;
  hasVerifiedPayment(principal: Principal, caseId: string): Promise<boolean>;
}
