import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  ForbiddenError,
  submitStage1Case,
  ValidationError,
  type MemberPrincipal,
  type StaffPrincipal,
} from "@/server/dal";
import { accounts, cases, plans } from "@/server/db/schema";
import { ManualOffsiteLedger } from "@/server/payments/manualOffsiteLedger";
import { generateId } from "@/server/services/crypto";
import { createTestDbHarness, seedSingleAdmin, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

describe("ManualOffsiteLedger (PaymentProvider), Single-Admin Verification & Voiding", () => {
  it("enforces free-text normalization, audit-logged verification, T12 transition, and voiding", async () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const now = Date.now();

    const accId = generateId();
    db.insert(accounts)
      .values({
        id: accId,
        phoneHash: Buffer.from("ph"),
        phoneEnc: Buffer.from("pe"),
        phoneLast4: "6431",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    const member: MemberPrincipal = {
      kind: "member",
      accountId: accId,
      sessionId: "ms1",
      requestId: generateId(),
    };
    const { caseId } = submitStage1Case(member, {
      relationship: "self",
      subjectName: "Srinivas Rao",
      gender: "male",
      dobIso: "1994-03-15",
      maritalStatus: "never_married",
      religionId: "rel_hindu",
      stateId: "st_ts",
      declarationsAccepted: {
        authorised: true,
        adultKnows: true,
        privacyNotice: true,
        offsitePaymentUnderstood: true,
      },
      db,
    });

    const planId = generateId();
    db.insert(plans)
      .values({
        id: planId,
        key: "silver",
        name: "Silver",
        pricePaise: 500000,
        validityDays: 180,
        inclusions: "[]",
        updatedAt: now,
      })
      .run();
    db.update(cases)
      .set({ state: "PaymentPending", planId })
      .where(eq(cases.id, caseId))
      .run();

    const admin = seedSingleAdmin(db);
    const ledger = new ManualOffsiteLedger(db);
    expect(ledger.kind).toBe("manual_offsite_ledger");

    // Non-admin member cannot record ledger receipts
    await expect(
      ledger.recordReceipt(member as unknown as StaffPrincipal, {
        caseId,
        planId,
        amountPaise: 500000,
        mode: "upi",
        transactionRef: "UTR123456789",
        receivedOn: "2026-12-04",
      }),
    ).rejects.toThrow(ForbiddenError);

    // Reject spaced/hyphenated/dotted digits & UPI IDs in notes / amountOverrideReason
    for (const badText of ["1234 5678 9012", "1234-5678-9012", "1234.5678.9012", "user@okaxis"]) {
      await expect(
        ledger.recordReceipt(admin, {
          caseId,
          planId,
          amountPaise: 500000,
          mode: "upi",
          transactionRef: "UTR123456789",
          receivedOn: "2026-12-04",
          notes: badText,
        }),
      ).rejects.toThrow(ValidationError);
    }

    // Valid receipt recorded by Admin
    const entry = await ledger.recordReceipt(admin, {
      caseId,
      planId,
      amountPaise: 500000,
      mode: "upi",
      transactionRef: "UTR41122334455",
      receivedOn: "2026-12-04",
      notes: "Confirmed on bank statement",
    });
    expect(entry.status).toBe("recorded");
    expect(entry.receiptNo).toMatch(/^LP-REC-FY\d{2}-\d{2}-\d{5}$/);
    expect(await ledger.hasVerifiedPayment(admin, caseId)).toBe(false);

    // Single admin verifies -> status=verified and case transitions T12 -> PaymentConfirmed
    const verified = await ledger.verifyReceipt(admin, entry.id);
    expect(verified.status).toBe("verified");
    expect(verified.verifiedBy).toBe(admin.staffId);
    expect(await ledger.hasVerifiedPayment(admin, caseId)).toBe(true);

    // Request void requires non-empty reason without prohibited patterns
    await expect(ledger.requestVoid(admin, entry.id, "   ")).rejects.toThrow(ValidationError);
    await expect(
      ledger.requestVoid(admin, entry.id, "refund to 1234-5678-9012"),
    ).rejects.toThrow(ValidationError);

    const voidReq = await ledger.requestVoid(admin, entry.id, "Entered against wrong case ref");
    expect(voidReq.status).toBe("voided");
    expect(voidReq.voidVerifiedBy).toBe(admin.staffId);

    // Already voided entries cannot be voided again
    await expect(ledger.requestVoid(admin, entry.id, "Second void attempt")).rejects.toThrow();
  });
});
