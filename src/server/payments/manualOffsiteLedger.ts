import {
  recordLedgerReceiptDal,
  recordRefundDal,
  requestLedgerVoidDal,
  verifyLedgerReceiptDal,
  verifyLedgerVoidDal,
  verifyRefundDal,
  hasVerifiedPaymentDal,
} from "@/server/dal/ledger";
import type { Principal, StaffPrincipal } from "@/server/dal/types";
import type {
  LedgerEntry,
  PaymentProvider,
  RecordReceiptInput,
  RecordRefundInput,
  RefundRecord,
} from "./types";

type LedgerDb = NonNullable<Parameters<typeof recordLedgerReceiptDal>[2]>["db"];

/**
 * Sole PaymentProvider implementation: ManualOffsiteLedger.
 * Zero online payment processing, zero gateway SDKs, record-keeping only.
 */
export class ManualOffsiteLedger implements PaymentProvider {
  readonly kind = "manual_offsite_ledger" as const;
  private readonly db?: LedgerDb;

  constructor(db?: LedgerDb) {
    this.db = db;
  }

  async recordReceipt(
    principal: StaffPrincipal,
    input: RecordReceiptInput,
  ): Promise<LedgerEntry> {
    return recordLedgerReceiptDal(principal, input, { db: this.db });
  }

  async verifyReceipt(
    principal: StaffPrincipal,
    entryId: string,
  ): Promise<LedgerEntry> {
    return verifyLedgerReceiptDal(principal, entryId, { db: this.db });
  }

  async requestVoid(
    principal: StaffPrincipal,
    entryId: string,
    reason: string,
  ): Promise<LedgerEntry> {
    return requestLedgerVoidDal(principal, entryId, reason, { db: this.db });
  }

  async verifyVoid(
    principal: StaffPrincipal,
    entryId: string,
  ): Promise<LedgerEntry> {
    return verifyLedgerVoidDal(principal, entryId, { db: this.db });
  }

  async recordRefund(
    principal: StaffPrincipal,
    input: RecordRefundInput,
  ): Promise<RefundRecord> {
    return recordRefundDal(principal, input, { db: this.db });
  }

  async verifyRefund(
    principal: StaffPrincipal,
    refundId: string,
  ): Promise<RefundRecord> {
    return verifyRefundDal(principal, refundId, { db: this.db });
  }

  async hasVerifiedPayment(
    principal: Principal,
    caseId: string,
  ): Promise<boolean> {
    return hasVerifiedPaymentDal(principal, caseId, { db: this.db });
  }
}
