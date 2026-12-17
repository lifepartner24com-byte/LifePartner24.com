import { afterEach, describe, expect, it } from "vitest";
import {
  adminGetUserWorkspace,
  adminReviewProfileDecision,
  findAndRankMatches,
  listFindMatchesForMember,
  recordMeetingOutcome,
  recordMemberProfileView,
  registerMemberAccount,
  respondToIncomingMatchRequest,
  scheduleMeeting,
  submitMemberMatchRequest,
  submitStage1Case,
  toggleMemberShortlist,
  type MemberPrincipal,
} from "@/dal";
import { getCollections } from "@/db/collections";
import { createTestDbHarness, seedSingleAdmin, type TestDbHarness } from "../helpers/test-env";

describe("Unified Biodata + End-to-End Member A <-> B Matching", () => {
  let harness: TestDbHarness | null = null;

  afterEach(async () => {
    if (harness) {
      await harness.cleanup();
      harness = null;
    }
  });

  it("runs A->B Like -> Incoming -> Accept -> Mutual Match and C<->D Mutual Like from Browse cleanly", async () => {
    harness = await createTestDbHarness();
    const db = harness.conn.db;
    const admin = await seedSingleAdmin(db);

    async function createVerifiedUser(
      name: string,
      gender: "male" | "female",
      email: string,
      phone: string,
      dobIso: string,
    ) {
      const reg = await registerMemberAccount(
        { kind: "anonymous", requestId: `reg_${name}`, ipHash: Buffer.alloc(32), uaSummary: "test" },
        {
          fullName: name,
          email,
          phoneRaw: phone,
          password: "StrongPassword!2026",
          confirmPassword: "StrongPassword!2026",
          termsAccepted: true,
          db,
        },
      );
      const principal: MemberPrincipal = {
        kind: "member",
        accountId: reg.accountId,
        sessionId: `sess_${reg.accountId}`,
        requestId: `req_${reg.accountId}`,
      };
      const intake = await submitStage1Case(principal, {
        relationship: "self",
        subjectName: name,
        gender,
        dobIso,
        maritalStatus: "never_married",
        religionId: "rel_hindu",
        stateId: "st_ts",
        educationSummary: "B.Tech",
        occupationSummary: "Software Engineer",
        heightCm: gender === "male" ? 175 : 162,
        motherTongueId: "lang_te",
        diet: "veg",
        smoke: "no",
        drink: "no",
        gotra: "Bharadwaja",
        nakshatra: "Rohini",
        rashi: "Vrishabha",
        family: { fatherName: "Father Name", motherName: "Mother Name" },
        preferences: { ageMin: 21, ageMax: 35, religionIds: ["rel_hindu"] },
        declarationsAccepted: {
          authorised: true,
          adultKnows: true,
          privacyNotice: true,
          offsitePaymentUnderstood: true,
        },
        db,
      });
      await adminReviewProfileDecision(admin, {
        caseId: intake.caseId,
        decision: "approve",
        db,
      });
      return { principal, ...intake };
    }

    // Scenario 1: A likes B -> B sees A immediately -> B accepts -> Both matched
    const userA = await createVerifiedUser("Aarav", "male", "a@example.com", "+919876543210", "1996-05-10");
    const userB = await createVerifiedUser("Ananya", "female", "b@example.com", "+919876543211", "1998-06-15");

    const aBrowse = await listFindMatchesForMember(userA.principal, userA.caseId, { db });
    expect(aBrowse.isApproved).toBe(true);
    expect(aBrowse.eligibleProfiles.some((p) => p.profileId === userB.profileId)).toBe(true);

    // Shortlist & Profile View
    const sl = await toggleMemberShortlist(userA.principal, {
      caseId: userA.caseId,
      targetProfileId: userB.profileId,
      db,
    });
    expect(sl.shortlisted).toBe(true);
    await recordMemberProfileView(userA.principal, {
      caseId: userA.caseId,
      targetProfileId: userB.profileId,
      db,
    });

    // A likes B
    const likeRes = await submitMemberMatchRequest(userA.principal, {
      caseId: userA.caseId,
      targetProfileId: userB.profileId,
      actionType: "like",
      db,
    });
    expect(likeRes.status).toBe("requested");

    // B immediately sees A in Incoming Requests and Profile Views
    const bBrowseBefore = await listFindMatchesForMember(userB.principal, userB.caseId, { db });
    expect(bBrowseBefore.profileViews.length).toBe(1);
    expect(bBrowseBefore.profileViews[0]?.viewerProfileId).toBe(userA.profileId);
    expect(
      bBrowseBefore.incomingRequests.some(
        (r) => r.fromProfileId === userA.profileId && r.status === "requested",
      ),
    ).toBe(true);

    // B accepts A -> Mutual Match!
    const acceptRes = await respondToIncomingMatchRequest(userB.principal, {
      requestId: likeRes.requestId,
      decision: "accept",
      db,
    });
    expect(acceptRes.mutualAcceptance).toBe(true);
    expect(acceptRes.status).toBe("mutual_acceptance");

    // Both A and B see mutual_acceptance (so Like button stays hidden for both)
    const aBrowseAfter = await listFindMatchesForMember(userA.principal, userA.caseId, { db });
    const bBrowseAfter = await listFindMatchesForMember(userB.principal, userB.caseId, { db });
    expect(
      aBrowseAfter.sentRequests.some(
        (r) => r.toProfileId === userB.profileId && r.status === "mutual_acceptance",
      ),
    ).toBe(true);
    expect(
      bBrowseAfter.sentRequests.some(
        (r) => r.toProfileId === userA.profileId && r.status === "mutual_acceptance",
      ),
    ).toBe(true);

    // Admin dedicated user pages show the mutual match & real names
    const adminA = await adminGetUserWorkspace(admin, userA.principal.accountId, { db });
    const adminB = await adminGetUserWorkspace(admin, userB.principal.accountId, { db });
    expect(adminA.matches.mutualMatches.length).toBe(1);
    expect(adminA.matches.mutualMatches[0]?.otherName).toBe("Ananya");
    expect(adminB.matches.mutualMatches.length).toBe(1);
    expect(adminB.matches.mutualMatches[0]?.otherName).toBe("Aarav");
    expect(adminA.matches.suggestions[0]?.candidateName).toBe("Ananya");

    // Scenario 2: C likes D, then D likes C from Browse -> auto-matches!
    const userC = await createVerifiedUser("Karthik", "male", "c@example.com", "+919876543212", "1995-03-12");
    const userD = await createVerifiedUser("Divya", "female", "d@example.com", "+919876543213", "1997-08-20");

    const cLike = await submitMemberMatchRequest(userC.principal, {
      caseId: userC.caseId,
      targetProfileId: userD.profileId,
      actionType: "like",
      db,
    });
    expect(cLike.status).toBe("requested");

    const dLikeBack = await submitMemberMatchRequest(userD.principal, {
      caseId: userD.caseId,
      targetProfileId: userC.profileId,
      actionType: "like",
      db,
    });
    expect(dLikeBack.status).toBe("mutual_acceptance");

    const adminC = await adminGetUserWorkspace(admin, userC.principal.accountId, { db });
    expect(adminC.matches.mutualMatches.length).toBe(1);
    expect(adminC.matches.mutualMatches[0]?.otherName).toBe("Divya");

    // Scenario 3: Competing request auto-rejection + Meeting Match Rejected -> profiles remain eligible
    const userE = await createVerifiedUser("Rohan", "male", "e@example.com", "+919876543214", "1994-11-05");
    const userF = await createVerifiedUser("Meera", "female", "f@example.com", "+919876543215", "1997-04-12");
    const userG = await createVerifiedUser("Vikram", "male", "g@example.com", "+919876543216", "1995-07-21");

    const eLikesF = await submitMemberMatchRequest(userE.principal, {
      caseId: userE.caseId,
      targetProfileId: userF.profileId,
      actionType: "like",
      db,
    });
    const gLikesF = await submitMemberMatchRequest(userG.principal, {
      caseId: userG.caseId,
      targetProfileId: userF.profileId,
      actionType: "like",
      db,
    });
    expect(eLikesF.status).toBe("requested");
    expect(gLikesF.status).toBe("requested");

    // F accepts E -> G's pending request to F must be auto-rejected!
    const fAcceptsE = await respondToIncomingMatchRequest(userF.principal, {
      requestId: eLikesF.requestId,
      decision: "accept",
      db,
    });
    expect(fAcceptsE.mutualAcceptance).toBe(true);

    const cols = getCollections(db);
    const gReqDoc = await cols.suggestions.findOne({ id: gLikesF.requestId });
    expect(gReqDoc?.status).toBe("rejected");
    const gNotice = await cols.notifications.findOne({
      accountId: userG.principal.accountId,
      templateKey: "match_closed_other_matched",
    });
    expect(gNotice).toBeTruthy();

    // Admin schedules meeting for E & F, then selects Match Rejected -> both remain eligible in Find Matches
    const introEF = await cols.introductions.findOne({
      $or: [
        { aProfileId: userE.profileId, bProfileId: userF.profileId },
        { aProfileId: userF.profileId, bProfileId: userE.profileId },
      ],
    });
    expect(introEF).toBeTruthy();
    const meetingEF = await scheduleMeeting(admin, {
      introductionId: introEF!.id,
      scheduledAt: Date.now() + 86_400_000,
      mode: "office",
      db,
    });
    const rejRes = await recordMeetingOutcome(admin, {
      meetingId: meetingEF.meetingId,
      aOutcome: "not_proceeding",
      bOutcome: "not_proceeding",
      db,
    });
    expect(rejRes.closedMatched).toBe(false);

    // G can still see F in Find Matches (Match Rejected keeps both eligible)
    const gBrowseAfterRej = await listFindMatchesForMember(userG.principal, userG.caseId, { db });
    expect(gBrowseAfterRej.eligibleProfiles.some((p) => p.profileId === userF.profileId)).toBe(true);

    // Scenario 4: Admin schedules meeting for C & D, then selects Match Confirmed ->
    // both removed from Find Matches, invisible to third parties, and excluded from auto-matching
    const introCD = await cols.introductions.findOne({
      $or: [
        { aProfileId: userC.profileId, bProfileId: userD.profileId },
        { aProfileId: userD.profileId, bProfileId: userC.profileId },
      ],
    });
    expect(introCD).toBeTruthy();
    const meetingCD = await scheduleMeeting(admin, {
      introductionId: introCD!.id,
      scheduledAt: Date.now() + 86_400_000,
      mode: "office",
      db,
    });
    const confRes = await recordMeetingOutcome(admin, {
      meetingId: meetingCD.meetingId,
      aOutcome: "proceeding",
      bOutcome: "proceeding",
      db,
    });
    expect(confRes.closedMatched).toBe(true);

    // Neither C nor D is visible to third parties (G or F) in Find Matches
    const gBrowseAfterConf = await listFindMatchesForMember(userG.principal, userG.caseId, { db });
    expect(gBrowseAfterConf.eligibleProfiles.some((p) => p.profileId === userD.profileId)).toBe(false);
    const fBrowseAfterConf = await listFindMatchesForMember(userF.principal, userF.caseId, { db });
    expect(fBrowseAfterConf.eligibleProfiles.some((p) => p.profileId === userC.profileId)).toBe(false);

    // Both C and D are excluded from Admin's future matching suggestions
    const rankedForG = await findAndRankMatches(admin, userG.caseId, { db });
    expect(rankedForG.some((r) => r.candidateProfileId === userD.profileId)).toBe(false);
    const rankedForF = await findAndRankMatches(admin, userF.caseId, { db });
    expect(rankedForF.some((r) => r.candidateProfileId === userC.profileId)).toBe(false);

    // C and D themselves cannot browse Find Matches anymore
    const cBrowseClosed = await listFindMatchesForMember(userC.principal, userC.caseId, { db });
    expect(cBrowseClosed.isApproved).toBe(false);
  });
});
