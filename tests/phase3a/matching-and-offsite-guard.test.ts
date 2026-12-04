import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import {
  approveAndSendSuggestion,
  ConflictError,
  findAndRankMatches,
  ForbiddenError,
  listMemberSuggestions,
  logCallAttempt,
  markIntroductionDetailsShared,
  recordConsent,
  recordMeetingOutcome,
  respondToSuggestion,
  scheduleMeeting,
  selfAssignCase,
  submitStage1Case,
  type MemberPrincipal,
  type RoleKey,
  type StaffPrincipal,
} from "@/server/dal";
import {
  accounts,
  cases,
  partnerPreferences,
  profiles,
  staffUsers,
} from "@/server/db/schema";
import { openEncryptedDatabase } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import {
  scanHtmlForOffsitePaymentViolations,
  scanImageForQrCode,
} from "@/server/security/offsitePaymentGuard";
import { generateId } from "@/server/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function makeStaff(db: TestDbHarness["conn"]["db"], roles: RoleKey[]): StaffPrincipal {
  const id = generateId();
  const now = Date.now();
  db.insert(staffUsers)
    .values({
      id,
      username: `st_${id}`,
      displayName: `Staff ${roles[0]}`,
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
    displayName: `Staff ${roles[0]}`,
    roles,
    sessionId: `ss_${id}`,
    mfa: true,
    accessJwtSub: `sub_${id}`,
    requestId: generateId(),
  };
}

function seedActiveCandidate(
  db: TestDbHarness["conn"]["db"],
  opts: {
    name: string;
    gender: "male" | "female";
    dobIso: string;
    religionId?: string;
    casteId?: string;
    heightCm?: number;
    stateId?: string;
    cityId?: string;
  },
) {
  const accId = generateId();
  const now = Date.now();
  db.insert(accounts)
    .values({
      id: accId,
      phoneHash: Buffer.from(`ph_${accId}`),
      phoneEnc: Buffer.from(`pe_${accId}`),
      phoneLast4: "6431",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const member: MemberPrincipal = {
    kind: "member",
    accountId: accId,
    sessionId: `ms_${accId}`,
    requestId: generateId(),
  };
  const created = submitStage1Case(member, {
    relationship: "self",
    subjectName: opts.name,
    gender: opts.gender,
    dobIso: opts.dobIso,
    maritalStatus: "never_married",
    religionId: opts.religionId ?? "rel_hindu",
    casteId: opts.casteId ?? "caste_reddy",
    stateId: opts.stateId ?? "st_ts",
    cityId: opts.cityId ?? "city_hyd",
    declarationsAccepted: {
      authorised: true,
      adultKnows: true,
      privacyNotice: true,
      offsitePaymentUnderstood: true,
    },
    db,
  });

  db.update(profiles)
    .set({
      isMatchable: 1,
      heightCm: opts.heightCm ?? 168,
      diet: "veg",
      educationLevelId: "edu_bachelors",
      occupationId: "occ_software",
      activatedAt: now,
    })
    .where(eq(profiles.id, created.profileId))
    .run();

  db.update(cases)
    .set({ state: "Active", activatedAt: now })
    .where(eq(cases.id, created.caseId))
    .run();

  db.insert(partnerPreferences)
    .values({
      profileId: created.profileId,
      ageMin: 23,
      ageMax: 35,
      heightMinCm: 150,
      heightMaxCm: 190,
      maritalStatuses: JSON.stringify(["never_married"]),
      religionIds: JSON.stringify(["rel_hindu"]),
      casteIds: JSON.stringify(["caste_reddy"]),
      strictFlags: JSON.stringify({ religion: true, maritalStatus: true }),
      updatedAt: now,
    })
    .run();

  return { member, profileId: created.profileId, caseId: created.caseId };
}

describe("Matching Query Budget, Introductions Consent Gating & Offsite Payment Guard", () => {
  it("runs deterministic matching within <=4 SQL queries, hides identity until consent, and completes full introduction -> Closed(Matched)", () => {
    harness = createTestDbHarness();

    let queryCount = 0;
    const instrumented = openEncryptedDatabase({
      dbPath: harness.dbPath,
      onQuery: () => {
        queryCount += 1;
      },
    });
    runMigrations(instrumented);
    const db = instrumented.db;

    try {
      const mm = makeStaff(db, ["matchmaker"]);
      const desk = makeStaff(db, ["registration_desk"]);

      const groom = seedActiveCandidate(db, {
        name: "Arjun Reddy",
        gender: "male",
        dobIso: "1995-05-10",
        heightCm: 176,
      });
      const bride = seedActiveCandidate(db, {
        name: "Sneha Reddy",
        gender: "female",
        dobIso: "1997-08-12",
        heightCm: 162,
      });
      // Non-matching religion should be filtered out
      seedActiveCandidate(db, {
        name: "Mary John",
        gender: "female",
        dobIso: "1997-08-12",
        religionId: "rel_christian",
        casteId: undefined,
      });

      db.update(cases)
        .set({ assignedMatchmakerId: mm.staffId, assignedDeskId: desk.staffId })
        .where(eq(cases.id, groom.caseId))
        .run();

      queryCount = 0;
      const ranked = findAndRankMatches(mm, groom.caseId, { db });
      // Strict query budget: <= 4 queries
      expect(queryCount).toBeLessThanOrEqual(4);
      expect(ranked.length).toBe(1);
      expect(ranked[0]!.candidateProfileId).toBe(bride.profileId);

      // Staff approves suggestion (T22)
      const { suggestionId } = approveAndSendSuggestion(mm, {
        caseId: groom.caseId,
        candidate: ranked[0]!,
        db,
      });

      // Member view returns ONLY non-identifying summary (NO name, NO contact)
      const memberViews = listMemberSuggestions(groom.member, groom.caseId, { db });
      expect(memberViews.length).toBe(1);
      expect(JSON.stringify(memberViews[0])).not.toContain("Sneha");
      expect(JSON.stringify(memberViews[0])).not.toContain("6431");

      // Groom taps Interested -> T24/T25 CounterpartyFlagged; bride's case remains Active
      const resp = respondToSuggestion(groom.member, suggestionId, true, { db });
      expect(resp.caseState).toBe("CounterpartyFlagged");
      const brideCaseAfterInterest = db
        .select({ state: cases.state })
        .from(cases)
        .where(eq(cases.id, bride.caseId))
        .get()!;
      expect(brideCaseAfterInterest.state).toBe("Active");

      // Direct DB trigger + DAL block sharing details before BOTH share_details consents exist
      expect(() =>
        markIntroductionDetailsShared(desk, {
          introductionId: resp.introductionId!,
          aConsentId: "missing",
          bConsentId: "missing",
          db,
        }),
      ).toThrow(ConflictError);

      // Desk calls both parties and records share_details consents
      const callA = logCallAttempt(desk, {
        caseId: groom.caseId,
        calledParty: "subject",
        calledDifferentNumber: true,
        outcome: "reached",
        recordingNoticeGiven: true,
        recordingConsent: "not_recorded",
        db,
      });
      const consentA = recordConsent(desk, {
        profileId: groom.profileId,
        caseId: groom.caseId,
        consentType: "share_details",
        scopeRef: resp.introductionId!,
        status: "granted",
        givenBy: "subject",
        method: "phone_call",
        callLogId: callA.callLogId,
        calledDifferentNumber: true,
        noticeVersion: "v1",
        purposeCode: "introduction",
        db,
      });

      // Unassigned desk staff cannot record share_details consent on bride's case
      expect(() =>
        recordConsent(desk, {
          profileId: bride.profileId,
          caseId: bride.caseId,
          consentType: "share_details",
          scopeRef: resp.introductionId!,
          status: "granted",
          givenBy: "subject",
          method: "phone_call",
          callLogId: callA.callLogId,
          calledDifferentNumber: true,
          noticeVersion: "v1",
          purposeCode: "introduction",
          db,
        }),
      ).toThrow(ForbiddenError);

      selfAssignCase(desk, bride.caseId, { db });
      const callB = logCallAttempt(desk, {
        caseId: bride.caseId,
        calledParty: "subject",
        calledDifferentNumber: true,
        outcome: "reached",
        recordingNoticeGiven: true,
        recordingConsent: "not_recorded",
        db,
      });
      const consentB = recordConsent(desk, {
        profileId: bride.profileId,
        caseId: bride.caseId,
        consentType: "share_details",
        scopeRef: resp.introductionId!,
        status: "granted",
        givenBy: "subject",
        method: "phone_call",
        callLogId: callB.callLogId,
        calledDifferentNumber: true,
        noticeVersion: "v1",
        purposeCode: "introduction",
        db,
      });

      // BothConsented (T27 & T27b)
      markIntroductionDetailsShared(desk, {
        introductionId: resp.introductionId!,
        aConsentId: consentA.id,
        bConsentId: consentB.id,
        db,
      });

      // Schedule meeting (T28) & close matched (T31)
      const { meetingId } = scheduleMeeting(desk, {
        introductionId: resp.introductionId!,
        scheduledAt: Date.now() + 86_400_000,
        mode: "office",
        locationNote: "Vidya Nagar Office",
        db,
      });
      const outcomeRes = recordMeetingOutcome(desk, {
        meetingId,
        aOutcome: "proceeding",
        bOutcome: "proceeding",
        db,
      });
      expect(outcomeRes.closedMatched).toBe(true);

      const finalA = db.select().from(cases).where(eq(cases.id, groom.caseId)).get()!;
      const finalB = db.select().from(cases).where(eq(cases.id, bride.caseId)).get()!;
      expect(finalA.state).toBe("Closed");
      expect(finalA.closedOutcome).toBe("Matched");
      expect(finalB.state).toBe("Closed");
      expect(finalB.closedOutcome).toBe("Matched");
    } finally {
      instrumented.close();
    }
  });

  it("offsite-payment guard catches payment fields, UPI handles, IFSCs, gateway scripts, and permits valid emails", async () => {
    const cleanHtml = `
      <main>
        <p>Email: Lifepartner24.com@gmail.com | info@lifepartner24.com</p>
        <p>Lifepartner24 will never ask for payment through this website, by link, or by QR code.</p>
      </main>
    `;
    expect(scanHtmlForOffsitePaymentViolations(cleanHtml)).toEqual([]);

    expect(
      scanHtmlForOffsitePaymentViolations(`<input name="card_number" type="text" />`).length,
    ).toBeGreaterThan(0);
    expect(
      scanHtmlForOffsitePaymentViolations(`<a href="upi://pay?pa=test@okicici">Pay</a>`).length,
    ).toBeGreaterThan(0);
    expect(
      scanHtmlForOffsitePaymentViolations(`<p>Pay to ramesh@okicici or IFSC SBIN0001234</p>`).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      scanHtmlForOffsitePaymentViolations(`<script src="https://checkout.razorpay.com/v1/checkout.js"></script>`).length,
    ).toBeGreaterThan(0);

    // Non-QR blank image passes scanImageForQrCode cleanly
    const plainImg = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 250, g: 247, b: 240 } },
    })
      .png()
      .toBuffer();
    expect(await scanImageForQrCode(plainImg)).toBeNull();
  });
});
