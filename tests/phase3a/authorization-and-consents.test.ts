import { afterEach, describe, expect, it } from "vitest";
import {
  assertStaffPermission,
  ConflictError,
  ForbiddenError,
  getStaffCaseFullProfile,
  listDeskQueue,
  logCallAttempt,
  recordConsent,
  revealCasePhone,
  selfAssignCase,
  submitStage1Case,
  transitionCaseState,
  verifyAuditChain,
  type MemberPrincipal,
  type StaffPrincipal,
} from "@/server/dal";
import { accounts, riskFlags, staffAlerts } from "@/server/db/schema";
import { encryptField, generateId } from "@/server/services/crypto";
import { createTestDbHarness, seedSingleAdmin, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function seedMember(db: TestDbHarness["conn"]["db"]): MemberPrincipal {
  const id = generateId();
  const now = Date.now();
  db.insert(accounts)
    .values({
      id,
      phoneHash: Buffer.from(`ph_${id}`),
      phoneEnc: encryptField("accounts", "phone_enc", id, "+919291456431"),
      phoneLast4: "6431",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return { kind: "member", accountId: id, sessionId: `sess_${id}`, requestId: generateId() };
}

describe("P01-P45 Authorization Negative Tests & Consent Register", () => {
  it("permits operational access for single Admin while denying P37/P45 and member principals", () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const member = seedMember(db);
    const admin = seedSingleAdmin(db);

    const created = submitStage1Case(member, {
      relationship: "daughter",
      subjectName: "Kavya Rao",
      gender: "female",
      dobIso: "1997-04-10",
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

    const q = listDeskQueue(admin, { db });
    expect(q.some((item) => item.caseId === created.caseId && item.subjectFirstName === "Kavya")).toBe(
      true,
    );

    selfAssignCase(admin, created.caseId, { db });
    expect(revealCasePhone(admin, created.caseId, { db }).phoneE164).toBe("+919291456431");

    const fullView = getStaffCaseFullProfile(admin, created.caseId, { db });
    expect(fullView.watermark).toContain(admin.displayName);

    // Prohibited admin capabilities: staff provisioning (P37) & bulk export (P45) remain denied
    expect(() => assertStaffPermission(admin, "P37")).toThrow(ForbiddenError);
    expect(() => assertStaffPermission(admin, "P45")).toThrow(ForbiddenError);

    // Regular member principal is denied all admin permissions
    expect(() => assertStaffPermission(member as unknown as StaffPrincipal, "P01")).toThrow(
      ForbiddenError,
    );
    expect(() => listDeskQueue(member as unknown as StaffPrincipal, { db })).toThrow(ForbiddenError);
  });

  it("records called_different_number and auto-flags same-number subject consent for review", () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const member = seedMember(db);
    const admin = seedSingleAdmin(db);

    const created = submitStage1Case(member, {
      relationship: "son",
      subjectName: "Vikram Reddy",
      gender: "male",
      dobIso: "1995-08-20",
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
    selfAssignCase(admin, created.caseId, { db });

    const { callLogId } = logCallAttempt(admin, {
      caseId: created.caseId,
      calledParty: "subject",
      calledDifferentNumber: false,
      outcome: "reached",
      recordingNoticeGiven: true,
      recordingConsent: "not_recorded",
      db,
    });

    const t04 = transitionCaseState(admin, {
      caseId: created.caseId,
      transitionId: "T04",
      toState: "Called",
      expectedVersion: 1,
      db,
    });
    expect(t04.state).toBe("Called");

    // Cannot move to ConsentVerified without subject listing consent
    expect(() =>
      transitionCaseState(admin, {
        caseId: created.caseId,
        transitionId: "T07",
        toState: "ConsentVerified",
        expectedVersion: t04.version,
        checklist: {
          submitterIdentity: true,
          relationship: true,
          subjectConsent: true,
          minimumAge: true,
          serviceExplained: true,
          offsitePaymentExplained: true,
        },
        db,
      }),
    ).toThrow(ConflictError);

    // Member cannot self-grant listing consent
    expect(() =>
      recordConsent(member, {
        profileId: created.profileId,
        caseId: created.caseId,
        consentType: "listing",
        status: "granted",
        givenBy: "subject",
        method: "in_app",
        noticeVersion: "v1",
        purposeCode: "matchmaking",
        db,
      }),
    ).toThrow(ForbiddenError);

    // Same-number third-party listing consent flags review alert
    const consentRes = recordConsent(admin, {
      profileId: created.profileId,
      caseId: created.caseId,
      consentType: "listing",
      status: "granted",
      givenBy: "subject",
      method: "phone_call",
      callLogId,
      calledDifferentNumber: false,
      noticeVersion: "v1",
      purposeCode: "matchmaking",
      db,
    });
    expect(consentRes.flaggedSameNumber).toBe(true);

    expect(db.select().from(riskFlags).all().some((f) => f.kind === "same_number_consent")).toBe(
      true,
    );
    expect(db.select().from(staffAlerts).all().some((a) => a.kind === "desk_lead_review")).toBe(
      true,
    );

    const t07 = transitionCaseState(admin, {
      caseId: created.caseId,
      transitionId: "T07",
      toState: "ConsentVerified",
      expectedVersion: t04.version,
      checklist: {
        submitterIdentity: true,
        relationship: true,
        subjectConsent: true,
        minimumAge: true,
        serviceExplained: true,
        offsitePaymentExplained: true,
      },
      db,
    });
    expect(t07.state).toBe("ConsentVerified");
    expect(verifyAuditChain(admin, db).valid).toBe(true);
  });
});
