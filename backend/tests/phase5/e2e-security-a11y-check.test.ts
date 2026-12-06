import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  approveAndSendSuggestion,
  findAndRankMatches,
  getMemberDashboard,
  logCallAttempt,
  markIntroductionDetailsShared,
  recordConsent,
  recordLedgerReceiptDal,
  recordMeetingOutcome,
  respondToSuggestion,
  saveStage2Biodata,
  scheduleMeeting,
  selfAssignCase,
  submitStage1Case,
  transitionCaseState,
  verifyAuditChain,
  verifyLedgerReceiptDal,
  type MemberPrincipal,
} from "@/dal";
import { getCollections } from "@/db/collections";
import { scanHtmlForOffsitePaymentViolations } from "@/security/offsitePaymentGuard";
import { encryptField, generateId, hmacKeyedHash } from "@/services/crypto";
import {
  createTestDbHarness,
  seedSingleAdmin,
  type TestDbHarness,
} from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(async () => {
  await harness?.cleanup();
  harness = null;
});

async function createMember(
  db: TestDbHarness["conn"]["db"],
  phone: string,
): Promise<MemberPrincipal> {
  const accountId = generateId();
  const now = Date.now();
  await getCollections(db).accounts.insertOne({
    _id: accountId,
    id: accountId,
    fullName: "Member User",
    phoneHash: hmacKeyedHash("01".repeat(32), phone),
    phoneEnc: encryptField("accounts", "phone_enc", accountId, phone),
    phoneLast4: phone.slice(-4),
    emailHash: null,
    emailEnc: null,
    emailVerifiedAt: null,
    passwordHash: null,
    failedLogins: 0,
    lockedUntil: null,
    termsAcceptedAt: now,
    preferredLanguage: "en",
    status: "active",
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
    deletedAt: null,
  });
  return {
    kind: "member",
    accountId,
    sessionId: `sess_${accountId}`,
    requestId: generateId(),
  };
}

describe("Phase 5 Full E2E Lifecycle, Security Regression & Static Accessibility Verification", () => {
  it("completes Stage 1 -> Verification -> Single-Admin Ledger -> Stage 2 -> Active -> Match -> Mutual Share -> Meeting -> Closed(Matched) with intact hash-chained audit", async () => {
    const h = await createTestDbHarness();
    harness = h;
    const { db } = h.conn;
    const cols = getCollections(db);
    const now = Date.now();

    const planId = generateId();
    await cols.plans.insertOne({
      _id: planId,
      id: planId,
      key: "std_e2e",
      name: "Standard E2E",
      pricePaise: 500_000,
      gstRateBp: 1800,
      validityDays: 180,
      inclusions: JSON.stringify(["Desk coordination"]),
      isPublic: 0,
      active: 1,
      sortOrder: 1,
      updatedBy: null,
      updatedAt: now,
    });

    const admin = await seedSingleAdmin(db);

    const memberA = await createMember(db, "+919800000001");
    const memberB = await createMember(db, "+919800000002");

    // 1. Both members submit Stage 1 requests
    const s1A = await submitStage1Case(memberA, {
      relationship: "self",
      subjectName: "Sita Devi",
      gender: "female",
      dobIso: "1998-04-10",
      maritalStatus: "never_married",
      religionId: "rel_hindu",
      casteId: "caste_reddy",
      stateId: "st_ts",
      cityId: "city_hyd",
      declarationsAccepted: {
        authorised: true,
        adultKnows: true,
        privacyNotice: true,
        offsitePaymentUnderstood: true,
      },
      now,
      db,
    });
    const s1B = await submitStage1Case(memberB, {
      relationship: "self",
      subjectName: "Rama Krishna",
      gender: "male",
      dobIso: "1996-02-15",
      maritalStatus: "never_married",
      religionId: "rel_hindu",
      casteId: "caste_reddy",
      stateId: "st_ts",
      cityId: "city_hyd",
      declarationsAccepted: {
        authorised: true,
        adultKnows: true,
        privacyNotice: true,
        offsitePaymentUnderstood: true,
      },
      now,
      db,
    });

    // 2. Drive each case through Verification Call -> Ledger -> Stage2 -> Active
    const bringCaseActive = async (
      member: MemberPrincipal,
      s1: typeof s1A,
      prefMin: number,
      prefMax: number,
    ) => {
      await selfAssignCase(admin, s1.caseId, { db, now });
      await transitionCaseState(admin, {
        caseId: s1.caseId,
        transitionId: "T04",
        toState: "Called",
        expectedVersion: 1,
        now,
        db,
      });
      const callRes = await logCallAttempt(admin, {
        caseId: s1.caseId,
        calledParty: "subject",
        calledDifferentNumber: false,
        outcome: "reached",
        recordingNoticeGiven: true,
        recordingConsent: "not_recorded",
        now,
        db,
      });
      await recordConsent(admin, {
        profileId: s1.profileId,
        caseId: s1.caseId,
        consentType: "listing",
        status: "granted",
        givenBy: "subject",
        method: "phone_call",
        callLogId: callRes.callLogId,
        calledDifferentNumber: false,
        noticeVersion: "2026.1",
        purposeCode: "listing",
        now,
        db,
      });
      await transitionCaseState(admin, {
        caseId: s1.caseId,
        transitionId: "T07",
        toState: "ConsentVerified",
        expectedVersion: 2,
        checklist: {
          submitterIdentity: true,
          relationship: true,
          subjectConsent: true,
          minimumAge: true,
          serviceExplained: true,
          offsitePaymentExplained: true,
        },
        now,
        db,
      });
      await transitionCaseState(admin, {
        caseId: s1.caseId,
        transitionId: "T11",
        toState: "PaymentPending",
        expectedVersion: 3,
        planId,
        now,
        db,
      });

      const rec = await recordLedgerReceiptDal(
        admin,
        {
          caseId: s1.caseId,
          planId,
          amountPaise: 500_000,
          mode: "upi",
          transactionRef: `UTR${s1.caseId.slice(0, 10).toUpperCase()}`,
          receivedOn: "2026-12-04",
        },
        { db, now },
      );
      await verifyLedgerReceiptDal(admin, rec.id, { db, now });

      await transitionCaseState(admin, {
        caseId: s1.caseId,
        transitionId: "T14",
        toState: "Approved",
        expectedVersion: 5,
        now,
        db,
      });
      await transitionCaseState(admin, {
        caseId: s1.caseId,
        transitionId: "T16",
        toState: "Stage2Open",
        expectedVersion: 6,
        now,
        db,
      });

      for (let i = 0; i < 2; i += 1) {
        const pid = `p_${i}_${s1.profileId}`;
        await cols.photos.insertOne({
          _id: pid,
          id: pid,
          profileId: s1.profileId,
          fileKey: `photos/${s1.profileId}_${i}.webp`,
          wrappedDek: Buffer.alloc(44, i + 1),
          sha256: Buffer.alloc(32, i + 1),
          phash: i + 1,
          width: 800,
          height: 1000,
          bytes: 10000,
          mime: "image/webp",
          variants: "{}",
          sortOrder: i,
          isPrimary: i === 0 ? 1 : 0,
          moderationStatus: "approved",
          moderatedBy: admin.staffId,
          moderatedAt: now,
          rejectionReason: null,
          rightsDeclaredAt: now,
          createdAt: now,
          deletedAt: null,
        });
      }

      await saveStage2Biodata(member, s1.profileId, {
        preferences: { ageMin: prefMin, ageMax: prefMax, maritalStatuses: ["never_married"] },
        grantCategoryConsents: ["cat_religion", "cat_caste"],
        submitForReview: true,
        expectedCaseVersion: 7,
        now,
        db,
      });

      await transitionCaseState(admin, {
        caseId: s1.caseId,
        transitionId: "T18",
        toState: "UnderReview",
        expectedVersion: 8,
        now,
        db,
      });
      await transitionCaseState(admin, {
        caseId: s1.caseId,
        transitionId: "T20",
        toState: "Active",
        expectedVersion: 9,
        now,
        db,
      });
    };

    await bringCaseActive(memberA, s1A, 24, 34);
    await bringCaseActive(memberB, s1B, 22, 32);

    // 3. Match, Approve, Express Interest, Share Mutual Consents, Meet & Match Close
    const candidates = await findAndRankMatches(admin, s1A.caseId, { now, db });
    expect(candidates.some((c) => c.candidateProfileId === s1B.profileId)).toBe(true);

    const matchB = candidates.find((c) => c.candidateProfileId === s1B.profileId)!;
    const sug = await approveAndSendSuggestion(admin, {
      caseId: s1A.caseId,
      candidate: matchB,
      now,
      db,
    });

    const resp = await respondToSuggestion(memberA, sug.suggestionId, true, { now, db });
    expect(resp.introductionId).toBeTruthy();
    const introId = resp.introductionId!;

    const callA2 = await logCallAttempt(admin, {
      caseId: s1A.caseId,
      calledParty: "subject",
      calledDifferentNumber: false,
      outcome: "reached",
      recordingNoticeGiven: true,
      recordingConsent: "not_recorded",
      now,
      db,
    });
    const callB2 = await logCallAttempt(admin, {
      caseId: s1B.caseId,
      calledParty: "subject",
      calledDifferentNumber: false,
      outcome: "reached",
      recordingNoticeGiven: true,
      recordingConsent: "not_recorded",
      now,
      db,
    });

    const aShare = await recordConsent(admin, {
      profileId: s1A.profileId,
      caseId: s1A.caseId,
      consentType: "share_details",
      scopeRef: introId,
      status: "granted",
      givenBy: "subject",
      method: "phone_call",
      callLogId: callA2.callLogId,
      calledDifferentNumber: false,
      noticeVersion: "2026.1",
      purposeCode: "intro_share",
      now,
      db,
    });
    const bShare = await recordConsent(admin, {
      profileId: s1B.profileId,
      caseId: s1B.caseId,
      consentType: "share_details",
      scopeRef: introId,
      status: "granted",
      givenBy: "subject",
      method: "phone_call",
      callLogId: callB2.callLogId,
      calledDifferentNumber: false,
      noticeVersion: "2026.1",
      purposeCode: "intro_share",
      now,
      db,
    });

    await markIntroductionDetailsShared(admin, {
      introductionId: introId,
      aConsentId: aShare.id,
      bConsentId: bShare.id,
      now,
      db,
    });

    const meeting = await scheduleMeeting(admin, {
      introductionId: introId,
      scheduledAt: now + 86_400_000,
      mode: "office",
      locationNote: "Vidya Nagar office",
      now,
      db,
    });
    const outcome = await recordMeetingOutcome(admin, {
      meetingId: meeting.meetingId,
      aOutcome: "proceeding",
      bOutcome: "proceeding",
      now,
      db,
    });
    expect(outcome.closedMatched).toBe(true);

    expect((await getMemberDashboard(memberA, { db })).profiles[0]?.closedOutcome).toBe(
      "Matched",
    );
    expect((await getMemberDashboard(memberB, { db })).profiles[0]?.closedOutcome).toBe(
      "Matched",
    );

    // 4. Verify cryptographic audit hash-chain across every step
    const chain = await verifyAuditChain(admin, db);
    expect(chain.valid).toBe(true);
    expect(chain.count).toBeGreaterThan(10);
  });

  it("enforces static accessibility, zero external fonts, and zero payment artifacts across frontend UI", () => {
    const srcRoot = path.resolve(process.cwd(), "..", "frontend", "src");
    const tsxFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".tsx")) tsxFiles.push(full);
      }
    };
    walk(srcRoot);
    expect(tsxFiles.length).toBeGreaterThan(10);

    for (const file of tsxFiles) {
      const code = fs.readFileSync(file, "utf8");
      const imgTags = code.match(/<img\b[^>]*>/g) ?? [];
      for (const tag of imgTags) {
        expect(tag, `<img> missing alt in ${file}`).toMatch(/\balt=/);
      }
      expect(code, `External font CDN prohibited in ${file}`).not.toContain(
        "fonts.googleapis.com",
      );
      if (
        !file.includes(`${path.sep}admin${path.sep}`) &&
        !file.includes("Admin") &&
        !file.includes(`${path.sep}desk${path.sep}`) &&
        !file.includes("Desk")
      ) {
        expect(scanHtmlForOffsitePaymentViolations(code), `Payment violation in ${file}`).toEqual(
          [],
        );
      }
    }
  });
});
