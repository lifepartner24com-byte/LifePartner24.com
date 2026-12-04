import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { proxy } from "@/proxy";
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
  type RoleKey,
  type StaffPrincipal,
} from "@/server/dal";
import { accounts, photos, plans, staffUsers } from "@/server/db/schema";
import { scanHtmlForOffsitePaymentViolations } from "@/server/security/offsitePaymentGuard";
import { encryptField, generateId, hmacKeyedHash } from "@/server/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function createMember(db: TestDbHarness["conn"]["db"], phone: string): MemberPrincipal {
  const accountId = generateId();
  const now = Date.now();
  db.insert(accounts)
    .values({
      id: accountId,
      phoneHash: hmacKeyedHash("01".repeat(32), phone),
      phoneEnc: encryptField("accounts", "phone_enc", accountId, phone),
      phoneLast4: phone.slice(-4),
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return {
    kind: "member",
    accountId,
    sessionId: `sess_${accountId}`,
    requestId: generateId(),
  };
}

function createStaff(db: TestDbHarness["conn"]["db"], roles: RoleKey[]): StaffPrincipal {
  const staffId = generateId();
  const now = Date.now();
  db.insert(staffUsers)
    .values({
      id: staffId,
      username: `st_${staffId}`,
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
    staffId,
    displayName: `Staff ${roles[0]}`,
    roles,
    sessionId: `ss_${staffId}`,
    mfa: true,
    accessJwtSub: `sub_${staffId}`,
    requestId: generateId(),
  };
}

describe("Phase 5 Full E2E Lifecycle, Security Regression & Static Accessibility Verification", () => {
  it("completes Stage 1 -> Verification -> 2P Ledger -> Stage 2 -> Active -> Match -> Mutual Share -> Meeting -> Closed(Matched) with intact hash-chained audit", () => {
    const h = createTestDbHarness();
    harness = h;
    const { db } = h.conn;
    const now = Date.now();

    const planId = generateId();
    db.insert(plans)
      .values({
        id: planId,
        key: "std_e2e",
        name: "Standard E2E",
        pricePaise: 500_000,
        validityDays: 180,
        inclusions: JSON.stringify(["Desk coordination"]),
        isPublic: 0,
        active: 1,
        sortOrder: 1,
        updatedAt: now,
      })
      .run();

    const desk = createStaff(db, ["registration_desk"]);
    const matchmaker = createStaff(db, ["matchmaker"]);
    const acctRecorder = createStaff(db, ["accounts"]);
    const acctVerifier = createStaff(db, ["accounts"]);
    const admin = createStaff(db, ["admin"]);

    const memberA = createMember(db, "+919800000001");
    const memberB = createMember(db, "+919800000002");

    // 1. Both members submit Stage 1 requests
    const s1A = submitStage1Case(memberA, {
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
    const s1B = submitStage1Case(memberB, {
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

    // 2. Helper to drive each case through Desk -> 2-Person Payment -> Stage2 -> Active
    const bringCaseActive = (member: MemberPrincipal, s1: typeof s1A, prefMin: number, prefMax: number) => {
      selfAssignCase(desk, s1.caseId, { db, now });
      transitionCaseState(desk, {
        caseId: s1.caseId,
        transitionId: "T04",
        toState: "Called",
        expectedVersion: 1,
        now,
        db,
      });
      const callRes = logCallAttempt(desk, {
        caseId: s1.caseId,
        calledParty: "subject",
        calledDifferentNumber: false,
        outcome: "reached",
        recordingNoticeGiven: true,
        recordingConsent: "not_recorded",
        now,
        db,
      });
      recordConsent(desk, {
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
      transitionCaseState(desk, {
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
      transitionCaseState(desk, {
        caseId: s1.caseId,
        transitionId: "T11",
        toState: "PaymentPending",
        expectedVersion: 3,
        planId,
        now,
        db,
      });

      const rec = recordLedgerReceiptDal(
        acctRecorder,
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
      verifyLedgerReceiptDal(acctVerifier, rec.id, { db, now });

      transitionCaseState(desk, {
        caseId: s1.caseId,
        transitionId: "T14",
        toState: "Approved",
        expectedVersion: 5,
        now,
        db,
      });
      transitionCaseState(desk, {
        caseId: s1.caseId,
        transitionId: "T16",
        toState: "Stage2Open",
        expectedVersion: 6,
        now,
        db,
      });

      for (let i = 0; i < 2; i += 1) {
        db.insert(photos)
          .values({
            id: `p_${i}_${s1.profileId}`,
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
            rightsDeclaredAt: now,
            createdAt: now,
          })
          .run();
      }

      saveStage2Biodata(member, s1.profileId, {
        preferences: { ageMin: prefMin, ageMax: prefMax, maritalStatuses: ["never_married"] },
        grantCategoryConsents: ["cat_religion", "cat_caste"],
        submitForReview: true,
        expectedCaseVersion: 7,
        now,
        db,
      });

      selfAssignCase(matchmaker, s1.caseId, { db, now });
      transitionCaseState(matchmaker, {
        caseId: s1.caseId,
        transitionId: "T18",
        toState: "UnderReview",
        expectedVersion: 8,
        now,
        db,
      });
      transitionCaseState(matchmaker, {
        caseId: s1.caseId,
        transitionId: "T20",
        toState: "Active",
        expectedVersion: 9,
        now,
        db,
      });
    };

    bringCaseActive(memberA, s1A, 24, 34);
    bringCaseActive(memberB, s1B, 22, 32);

    // 3. Match, Approve, Express Interest, Share Mutual Consents, Meet & Match Close
    const candidates = findAndRankMatches(matchmaker, s1A.caseId, { now, db });
    expect(candidates.some((c) => c.candidateProfileId === s1B.profileId)).toBe(true);

    const matchB = candidates.find((c) => c.candidateProfileId === s1B.profileId)!;
    const sug = approveAndSendSuggestion(matchmaker, {
      caseId: s1A.caseId,
      candidate: matchB,
      now,
      db,
    });

    const resp = respondToSuggestion(memberA, sug.suggestionId, true, { now, db });
    expect(resp.introductionId).toBeTruthy();
    const introId = resp.introductionId!;

    const callA2 = logCallAttempt(admin, {
      caseId: s1A.caseId,
      calledParty: "subject",
      calledDifferentNumber: false,
      outcome: "reached",
      recordingNoticeGiven: true,
      recordingConsent: "not_recorded",
      now,
      db,
    });
    const callB2 = logCallAttempt(admin, {
      caseId: s1B.caseId,
      calledParty: "subject",
      calledDifferentNumber: false,
      outcome: "reached",
      recordingNoticeGiven: true,
      recordingConsent: "not_recorded",
      now,
      db,
    });

    const aShare = recordConsent(admin, {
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
    const bShare = recordConsent(admin, {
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

    markIntroductionDetailsShared(admin, {
      introductionId: introId,
      aConsentId: aShare.id,
      bConsentId: bShare.id,
      now,
      db,
    });

    const meeting = scheduleMeeting(admin, {
      introductionId: introId,
      scheduledAt: now + 86_400_000,
      mode: "office",
      locationNote: "Vidya Nagar office",
      now,
      db,
    });
    const outcome = recordMeetingOutcome(admin, {
      meetingId: meeting.meetingId,
      aOutcome: "proceeding",
      bOutcome: "proceeding",
      now,
      db,
    });
    expect(outcome.closedMatched).toBe(true);

    expect(getMemberDashboard(memberA, { db }).profiles[0]?.closedOutcome).toBe("Matched");
    expect(getMemberDashboard(memberB, { db }).profiles[0]?.closedOutcome).toBe("Matched");

    // 4. Verify cryptographic audit hash-chain across every step
    const chain = verifyAuditChain(admin, db);
    expect(chain.valid).toBe(true);
    expect(chain.count).toBeGreaterThan(10);
  });

  it("enforces host-based routing isolation, private no-store headers, static a11y & zero payment artifacts across all routes", () => {
    const deskOnWww = proxy(
      new NextRequest("https://lifepartner24.com/desk/admin", {
        headers: { host: "lifepartner24.com" },
      }),
    );
    expect(deskOnWww.status).toBe(404);

    const apiDeskOnWww = proxy(
      new NextRequest("https://lifepartner24.com/api/desk/queue", {
        headers: { host: "lifepartner24.com" },
      }),
    );
    expect(apiDeskOnWww.status).toBe(404);

    const memberOnDesk = proxy(
      new NextRequest("https://desk.lifepartner24.com/account", {
        headers: { host: "desk.lifepartner24.com" },
      }),
    );
    expect(memberOnDesk.status).toBe(404);

    const privateRes = proxy(
      new NextRequest("https://lifepartner24.com/account", {
        headers: { host: "lifepartner24.com" },
      }),
    );
    expect(privateRes.headers.get("Cache-Control")).toContain("no-store");

    // Static Accessibility & Zero Payment Check across UI files
    const srcRoot = path.join(process.cwd(), "src");
    const tsxFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".tsx")) tsxFiles.push(full);
      }
    };
    walk(srcRoot);

    for (const file of tsxFiles) {
      const code = fs.readFileSync(file, "utf8");
      // Every <img> must specify an alt= attribute
      const imgTags = code.match(/<img\b[^>]*>/g) ?? [];
      for (const tag of imgTags) {
        expect(tag, `<img> missing alt in ${file}`).toMatch(/\balt=/);
      }
      // Zero external Google Fonts CDN references
      expect(code, `External font CDN prohibited in ${file}`).not.toContain(
        "fonts.googleapis.com",
      );
      if (!file.includes(`${path.sep}desk${path.sep}`) && !file.includes("Desk")) {
        expect(scanHtmlForOffsitePaymentViolations(code), `Payment violation in ${file}`).toEqual(
          [],
        );
      }
    }
  });
});
