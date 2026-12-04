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
  type RoleKey,
  type StaffPrincipal,
} from "@/server/dal";
import { accounts, riskFlags, staffAlerts, staffUsers } from "@/server/db/schema";
import { encryptField, generateId } from "@/server/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function seedStaff(db: TestDbHarness["conn"]["db"], roles: RoleKey[]): StaffPrincipal {
  const id = generateId();
  const now = Date.now();
  db.insert(staffUsers)
    .values({
      id,
      username: `u_${id}`,
      displayName: `Staff ${roles.join("+")}`,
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
    displayName: `Staff ${roles.join("+")}`,
    roles,
    sessionId: `sess_${id}`,
    mfa: true,
    accessJwtSub: `sub_${id}`,
    requestId: generateId(),
  };
}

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
  return { kind: "member", accountId: id, sessionId: `ms_${id}`, requestId: generateId() };
}

describe("P01-P45 Authorization Negative Tests & Consent Register", () => {
  it("enforces role boundaries (Desk denied P06, Matchmaker denied P07, unassigned denied, member denied)", () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const member = seedMember(db);
    const desk = seedStaff(db, ["registration_desk"]);
    const mm = seedStaff(db, ["matchmaker"]);
    const accountsStaff = seedStaff(db, ["accounts"]);
    const admin = seedStaff(db, ["admin"]);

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

    // Queue shows masked first name for Desk, denied for Matchmaker & Accounts
    const q = listDeskQueue(desk, { db });
    expect(q.some((item) => item.caseId === created.caseId && item.subjectFirstName === "Kavya")).toBe(true);
    expect(() => listDeskQueue(mm, { db })).toThrow(ForbiddenError);
    expect(() => listDeskQueue(accountsStaff, { db })).toThrow(ForbiddenError);

    // Desk cannot reveal phone BEFORE self-assignment; succeeds AFTER self-assignment
    expect(() => revealCasePhone(desk, created.caseId, { db })).toThrow(ForbiddenError);
    selfAssignCase(desk, created.caseId, { db });
    expect(revealCasePhone(desk, created.caseId, { db }).phoneE164).toBe("+919291456431");

    // Approved change 3: Desk is DENIED P06 (full Stage 2 profile) even on assigned case!
    expect(() => getStaffCaseFullProfile(desk, created.caseId, { db })).toThrow(ForbiddenError);

    // Matchmaker cannot self-assign before Stage2Received
    expect(() => selfAssignCase(mm, created.caseId, { db })).toThrow(ForbiddenError);

    // Admin can view full profile (logged + watermarked)
    const fullView = getStaffCaseFullProfile(admin, created.caseId, { db });
    expect(fullView.watermark).toContain(admin.displayName);

    // Accounts cannot view Stage 1 / Stage 2 / phone reveal
    expect(() => revealCasePhone(accountsStaff, created.caseId, { db })).toThrow(ForbiddenError);
    expect(() => getStaffCaseFullProfile(accountsStaff, created.caseId, { db })).toThrow(ForbiddenError);

    // Approved change 3: Matchmaker is DENIED P07 (phone reveal) even if assigned
    expect(() =>
      assertStaffPermission(mm, "P07", { assignedMatchmakerId: mm.staffId }),
    ).toThrow(ForbiddenError);

    // Bulk export P45 is denied to ALL roles including admin
    expect(() => assertStaffPermission(admin, "P45")).toThrow(ForbiddenError);
    expect(() => assertStaffPermission(member as unknown as StaffPrincipal, "P01")).toThrow(
      ForbiddenError,
    );
  });

  it("records called_different_number and auto-flags same-number subject consent for desk-lead review", () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const member = seedMember(db);
    const desk = seedStaff(db, ["registration_desk"]);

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
    selfAssignCase(desk, created.caseId, { db });

    const { callLogId } = logCallAttempt(desk, {
      caseId: created.caseId,
      calledParty: "subject",
      calledDifferentNumber: false, // SAME number as submitter!
      outcome: "reached",
      recordingNoticeGiven: true,
      recordingConsent: "not_recorded",
      db,
    });

    // Move DeskCallPending -> Called (T04)
    const t04 = transitionCaseState(desk, {
      caseId: created.caseId,
      transitionId: "T04",
      toState: "Called",
      expectedVersion: 1,
      db,
    });
    expect(t04.state).toBe("Called");

    // Cannot move to ConsentVerified without subject listing consent
    expect(() =>
      transitionCaseState(desk, {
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

    // Desk records subject listing consent with calledDifferentNumber=false -> flags desk_lead_review!
    const consentRes = recordConsent(desk, {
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

    // Now T07 -> ConsentVerified succeeds
    const t07 = transitionCaseState(desk, {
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
    expect(verifyAuditChain(desk, db).valid).toBe(true);
  });
});
