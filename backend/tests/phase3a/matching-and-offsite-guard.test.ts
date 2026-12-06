import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import {
  approveAndSendSuggestion,
  ConflictError,
  findAndRankMatches,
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
} from "@/dal";
import { getCollections } from "@/db/collections";
import {
  scanHtmlForOffsitePaymentViolations,
  scanImageForQrCode,
} from "@/security/offsitePaymentGuard";
import { generateId } from "@/services/crypto";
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

async function seedActiveCandidate(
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
  const cols = getCollections(db);
  const accId = generateId();
  const now = Date.now();
  await cols.accounts.insertOne({
    _id: accId,
    id: accId,
    fullName: opts.name,
    phoneHash: Buffer.from(`ph_${accId}`),
    phoneEnc: Buffer.from(`pe_${accId}`),
    phoneLast4: "6431",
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
  const member: MemberPrincipal = {
    kind: "member",
    accountId: accId,
    sessionId: `ms_${accId}`,
    requestId: generateId(),
  };
  const created = await submitStage1Case(member, {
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

  await cols.profiles.updateOne(
    { id: created.profileId },
    {
      $set: {
        isMatchable: 1,
        heightCm: opts.heightCm ?? 168,
        diet: "veg",
        educationLevelId: "edu_bachelors",
        occupationId: "occ_software",
        activatedAt: now,
      },
    },
  );

  await cols.cases.updateOne(
    { id: created.caseId },
    { $set: { state: "Active", activatedAt: now } },
  );

  await cols.partnerPreferences.insertOne({
    _id: created.profileId,
    profileId: created.profileId,
    ageMin: 23,
    ageMax: 35,
    heightMinCm: 150,
    heightMaxCm: 190,
    maritalStatuses: JSON.stringify(["never_married"]),
    religionIds: JSON.stringify(["rel_hindu"]),
    casteIds: JSON.stringify(["caste_reddy"]),
    denominationIds: null,
    educationMinRank: null,
    occupationIds: null,
    stateIds: null,
    cityIds: null,
    diets: null,
    strictFlags: JSON.stringify({ religion: true, maritalStatus: true }),
    otherExpectations: null,
    updatedAt: now,
  });

  return { member, profileId: created.profileId, caseId: created.caseId };
}

describe("Matching Query Filtering, Introductions Consent Gating & Offsite Payment Guard", () => {
  it("runs deterministic matching, hides identity until consent, and completes full introduction -> Closed(Matched)", async () => {
    harness = await createTestDbHarness();
    const db = harness.conn.db;
    const cols = getCollections(db);
    const admin = await seedSingleAdmin(db);

    const groom = await seedActiveCandidate(db, {
      name: "Arjun Reddy",
      gender: "male",
      dobIso: "1995-05-10",
      heightCm: 176,
    });
    const bride = await seedActiveCandidate(db, {
      name: "Sneha Reddy",
      gender: "female",
      dobIso: "1997-08-12",
      heightCm: 162,
    });
    await seedActiveCandidate(db, {
      name: "Mary John",
      gender: "female",
      dobIso: "1997-08-12",
      religionId: "rel_christian",
      casteId: undefined,
    });

    await cols.cases.updateOne(
      { id: groom.caseId },
      { $set: { assignedMatchmakerId: admin.staffId, assignedDeskId: admin.staffId } },
    );

    const ranked = await findAndRankMatches(admin, groom.caseId, { db });
    expect(ranked.length).toBe(1);
    expect(ranked[0]!.candidateProfileId).toBe(bride.profileId);

    // Admin approves suggestion (T22)
    const { suggestionId } = await approveAndSendSuggestion(admin, {
      caseId: groom.caseId,
      candidate: ranked[0]!,
      db,
    });

    // Member view returns ONLY non-identifying summary (NO name, NO contact)
    const memberViews = await listMemberSuggestions(groom.member, groom.caseId, { db });
    expect(memberViews.length).toBe(1);
    expect(JSON.stringify(memberViews[0])).not.toContain("Sneha");
    expect(JSON.stringify(memberViews[0])).not.toContain("6431");

    // Groom taps Interested -> CounterpartyFlagged; bride's case remains Active
    const resp = await respondToSuggestion(groom.member, suggestionId, true, { db });
    expect(resp.caseState).toBe("CounterpartyFlagged");
    const brideCaseAfterInterest = await cols.cases.findOne({ id: bride.caseId });
    expect(brideCaseAfterInterest?.state).toBe("Active");

    // DAL blocks sharing details before BOTH share_details consents exist
    await expect(
      markIntroductionDetailsShared(admin, {
        introductionId: resp.introductionId!,
        aConsentId: "missing",
        bConsentId: "missing",
        db,
      }),
    ).rejects.toThrow(ConflictError);

    // Admin calls both parties and records share_details consents
    const callA = await logCallAttempt(admin, {
      caseId: groom.caseId,
      calledParty: "subject",
      calledDifferentNumber: true,
      outcome: "reached",
      recordingNoticeGiven: true,
      recordingConsent: "not_recorded",
      db,
    });
    const consentA = await recordConsent(admin, {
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

    await selfAssignCase(admin, bride.caseId, { db });
    const callB = await logCallAttempt(admin, {
      caseId: bride.caseId,
      calledParty: "subject",
      calledDifferentNumber: true,
      outcome: "reached",
      recordingNoticeGiven: true,
      recordingConsent: "not_recorded",
      db,
    });
    const consentB = await recordConsent(admin, {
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

    await markIntroductionDetailsShared(admin, {
      introductionId: resp.introductionId!,
      aConsentId: consentA.id,
      bConsentId: consentB.id,
      db,
    });

    const { meetingId } = await scheduleMeeting(admin, {
      introductionId: resp.introductionId!,
      scheduledAt: Date.now() + 86_400_000,
      mode: "office",
      locationNote: "Vidya Nagar Office",
      db,
    });
    const outcomeRes = await recordMeetingOutcome(admin, {
      meetingId,
      aOutcome: "proceeding",
      bOutcome: "proceeding",
      db,
    });
    expect(outcomeRes.closedMatched).toBe(true);

    const finalA = await cols.cases.findOne({ id: groom.caseId });
    const finalB = await cols.cases.findOne({ id: bride.caseId });
    expect(finalA?.state).toBe("Closed");
    expect(finalA?.closedOutcome).toBe("Matched");
    expect(finalB?.state).toBe("Closed");
    expect(finalB?.closedOutcome).toBe("Matched");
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
      scanHtmlForOffsitePaymentViolations(
        `<script src="https://checkout.razorpay.com/v1/checkout.js"></script>`,
      ).length,
    ).toBeGreaterThan(0);

    const plainImg = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 250, g: 247, b: 240 } },
    })
      .png()
      .toBuffer();
    expect(await scanImageForQrCode(plainImg)).toBeNull();
  });
});
