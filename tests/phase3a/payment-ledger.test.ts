import { afterEach, describe, expect, it } from "vitest";
import {
  ForbiddenError,
  submitStage1Case,
  ValidationError,
  type MemberPrincipal,
  type RoleKey,
  type StaffPrincipal,
} from "@/server/dal";
import { accounts, cases, plans, staffUsers } from "@/server/db/schema";
import { ManualOffsiteLedger } from "@/server/payments/manualOffsiteLedger";
import { generateId } from "@/server/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function makeStaff(db: TestDbHarness["conn"]["db"], role: RoleKey): StaffPrincipal {
  const id = generateId();
  const now = Date.now();
  db.insert(staffUsers)
    .values({
      id,
      username: `acc_${id}`,
      displayName: `Accounts ${id.slice(0, 4)}`,
      passwordHash: "hash",
      mfaEnrolledAt: now,
      status: "active",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return {
    kind: "staff",
    staffId: id,
    displayName: `Accounts ${id.slice(0, 4)}`,
    roles: [role],
    sessionId: `s_${id}`,
    mfa: true,
    accessJwtSub: `sub_${id}`,
    requestId: generateId(),
  };
}

describe("ManualOffsiteLedger (PaymentProvider), Two-Person Verification & Voiding", () => {
  it("enforces free-text normalization, two-person verification, T12 transition, and two-person voiding", async () => {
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
      .where(eqCaseId(caseId))
      .run();

    const desk = makeStaff(db, "registration_desk");
    const acc1 = makeStaff(db, "accounts");
    const acc2 = makeStaff(db, "accounts");
    const ledger = new ManualOffsiteLedger(db);
    expect(ledger.kind).toBe("manual_offsite_ledger");

    // Desk cannot record ledger receipts (OI-37)
    await expect(
      ledger.recordReceipt(desk, {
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
        ledger.recordReceipt(acc1, {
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

    // Valid receipt recorded by acc1
    const entry = await ledger.recordReceipt(acc1, {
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
    expect(await ledger.hasVerifiedPayment(acc1, caseId)).toBe(false);

    // Same staff acc1 CANNOT verify their own entry
    await expect(ledger.verifyReceipt(acc1, entry.id)).rejects.toThrow(ForbiddenError);

    // Second staff acc2 verifies -> status=verified and case transitions T12 -> PaymentConfirmed
    const verified = await ledger.verifyReceipt(acc2, entry.id);
    expect(verified.status).toBe("verified");
    expect(verified.verifiedBy).toBe(acc2.staffId);
    expect(await ledger.hasVerifiedPayment(acc2, caseId)).toBe(true);

    // Request void requires non-empty reason without prohibited patterns
    await expect(ledger.requestVoid(acc1, entry.id, "   ")).rejects.toThrow(ValidationError);
    await expect(ledger.requestVoid(acc1, entry.id, "refund to 1234-5678-9012")).rejects.toThrow(
      ValidationError,
    );

    const voidReq = await ledger.requestVoid(acc1, entry.id, "Entered against wrong case ref");
    expect(voidReq.status).toBe("verified"); // still verified until second-person verifyVoid

    // Same person acc1 cannot verify their own void request
    await expect(ledger.verifyVoid(acc1, entry.id)).rejects.toThrow(ForbiddenError);

    // Second staff acc2 verifies void -> status=voided
    const voided = await ledger.verifyVoid(acc2, entry.id);
    expect(voided.status).toBe("voided");
    expect(voided.voidVerifiedBy).toBe(acc2.staffId);
  });
});

import { eq } from "drizzle-orm";
function eqCaseId(id: string) {
  return eq(cases.id, id);
}
