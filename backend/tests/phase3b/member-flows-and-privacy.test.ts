import { afterEach, describe, expect, it } from "vitest";
import {
  confirmEmailVerificationToken,
  ConflictError,
  createMemberPrivacyRequest,
  deleteOwnAccountCompletely,
  downloadMemberDataExport,
  getLatestIntakeDraft,
  getMemberDashboard,
  getMemberProfileDetail,
  NotFoundError,
  requestAccountEmailVerification,
  saveIntakeDraft,
  saveStage2Biodata,
  submitStage1Case,
  ValidationError,
  type MemberPrincipal,
} from "@/dal";
import { asBuffer } from "@/db/client";
import { getCollections } from "@/db/collections";
import { encryptField, generateId, hmacKeyedHash } from "@/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(async () => {
  await harness?.cleanup();
  harness = null;
});

async function createMember(
  db: TestDbHarness["conn"]["db"],
  phone = "+919876543210",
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

describe("Phase 3B Member Intake, Stage 2 Consents, Identity Lock & DPDP Privacy", () => {
  it("encrypts Stage 1 drafts, enforces Stage 2 category consents & identity lock, and handles GridFS DPDP exports", async () => {
    const h = await createTestDbHarness();
    harness = h;
    const { db, gridFs } = h.conn;
    const cols = getCollections(db);
    const member = await createMember(db);

    // 1. Stage 1 encrypted draft autosave
    const savedDraft = await saveIntakeDraft(member, {
      step: 2,
      data: { subjectName: "Ananya Reddy", dobIso: "1999-05-12" },
      db,
    });
    const rawDraftRow = await cols.intakeDrafts.findOne({ id: savedDraft.draftId });
    expect(asBuffer(rawDraftRow!.dataEnc).toString("utf8")).not.toContain("Ananya Reddy");
    expect((await getLatestIntakeDraft(member, { db }))?.data.subjectName).toBe("Ananya Reddy");

    // 2. Submit Stage 1 intake
    const s1 = await submitStage1Case(member, {
      relationship: "self",
      subjectName: "Ananya Reddy",
      gender: "female",
      dobIso: "1999-05-12",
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
      db,
    });

    const dash = await getMemberDashboard(member, { db });
    expect(dash.profiles).toHaveLength(1);
    expect(dash.profiles[0]!.refCode).toBe(s1.refCode);

    // 3. Advance case to Stage2Open (simulating post-verification + fee)
    await cols.cases.updateOne(
      { id: s1.caseId },
      { $set: { state: "Stage2Open", version: 5 } },
    );

    // FR-050: Cannot save horoscope/income/family without category consent
    await expect(
      saveStage2Biodata(member, s1.profileId, {
        gotra: "Bharadwaja",
        annualIncome: "15 LPA",
        preferences: { ageMin: 24, ageMax: 30, maritalStatuses: ["never_married"] },
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // FR-051: Cannot alter identity (subjectName/gender/dobIso) after ConsentVerified/Stage2Open
    await expect(
      saveStage2Biodata(member, s1.profileId, {
        subjectName: "Tampered Name",
        preferences: { ageMin: 24, ageMax: 30, maritalStatuses: ["never_married"] },
        grantCategoryConsents: ["cat_religion", "cat_caste"],
        db,
      }),
    ).rejects.toThrow(ConflictError);

    // T17 submission enforces minimum 2 photos before leaving Stage2Open
    await expect(
      saveStage2Biodata(member, s1.profileId, {
        gotra: "Bharadwaja",
        annualIncome: "15 LPA",
        family: { fatherOccupation: "Engineer" },
        preferences: { ageMin: 24, ageMax: 30, maritalStatuses: ["never_married"] },
        grantCategoryConsents: [
          "cat_religion",
          "cat_caste",
          "cat_horoscope",
          "cat_income",
          "cat_family",
        ],
        submitForReview: true,
        expectedCaseVersion: 5,
        db,
      }),
    ).rejects.toThrow(ConflictError);

    // Seed 2 profile photos to allow Stage2Received submission
    const now = Date.now();
    for (let i = 0; i < 2; i += 1) {
      const pid = `ph_${i}_${s1.profileId}`;
      await cols.photos.insertOne({
        _id: pid,
        id: pid,
        profileId: s1.profileId,
        fileKey: `photos/mock_${i}_${s1.profileId}.webp`,
        wrappedDek: Buffer.alloc(44, i + 1),
        sha256: Buffer.alloc(32, i + 2),
        phash: i + 1,
        width: 800,
        height: 1000,
        bytes: 12000,
        mime: "image/webp",
        variants: "{}",
        sortOrder: i,
        isPrimary: i === 0 ? 1 : 0,
        moderationStatus: "pending",
        moderatedBy: null,
        moderatedAt: null,
        rejectionReason: null,
        rightsDeclaredAt: now,
        createdAt: now,
        deletedAt: null,
      });
    }

    // Save validly with explicit category consents -> defaults visibility to staff_only (FR-049)
    const stage2Res = await saveStage2Biodata(member, s1.profileId, {
      gotra: "Bharadwaja",
      annualIncome: "15 LPA",
      family: { fatherOccupation: "Engineer" },
      preferences: { ageMin: 24, ageMax: 30, maritalStatuses: ["never_married"] },
      grantCategoryConsents: [
        "cat_religion",
        "cat_caste",
        "cat_horoscope",
        "cat_income",
        "cat_family",
      ],
      submitForReview: true,
      expectedCaseVersion: 5,
      db,
    });
    expect(stage2Res.submittedToStage2Received).toBe(true);
    expect(stage2Res.stagedForReview).toBe(false);

    const detail = await getMemberProfileDetail(member, s1.profileId, { db });
    expect(detail.visibility.horoscope).toBe("staff_only");
    expect(detail.visibility.income).toBe("staff_only");
    expect(detail.caseInfo?.state).toBe("Stage2Received");

    // Email verification + DPDP encrypted GridFS data export + IDOR check
    const emailReq = await requestAccountEmailVerification(member, "ananya@example.com", { db });
    await confirmEmailVerificationToken(member, emailReq.verificationToken, { db });
    const acctAfterEmail = await cols.accounts.findOne(
      { id: member.accountId },
      { projection: { emailVerifiedAt: 1 } },
    );
    expect(acctAfterEmail?.emailVerifiedAt).toBeTruthy();

    const exp = await createMemberPrivacyRequest(member, {
      kind: "export",
      db,
      gridFs,
    });
    expect(exp.exportId).toBeTruthy();

    const downloaded = await downloadMemberDataExport(member, exp.exportId!, {
      db,
      gridFs,
    });
    expect(downloaded.content).toContain("Ananya Reddy");

    const otherMember = await createMember(db, "+919111111111");
    await expect(
      downloadMemberDataExport(otherMember, exp.exportId!, {
        db,
        gridFs,
      }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      createMemberPrivacyRequest(member, {
        kind: "delete_account",
        confirmationText: "NOPE",
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // Full permanent account deletion wipes account, profiles, biodata, cases, drafts, exports & GridFS blobs
    await expect(
      deleteOwnAccountCompletely(member, {
        currentPassword: "any",
        confirmationText: "NOPE",
        db,
        gridFs,
      }),
    ).rejects.toThrow(ValidationError);

    const deleted = await deleteOwnAccountCompletely(member, {
      currentPassword: "unused-no-password-account",
      confirmationText: "DELETE",
      db,
      gridFs,
    });
    expect(deleted.deleted).toBe(true);
    expect(await cols.accounts.findOne({ id: member.accountId })).toBeNull();
    expect(await cols.profiles.findAll({ accountId: member.accountId })).toHaveLength(0);
    expect(await cols.cases.findAll({ accountId: member.accountId })).toHaveLength(0);
    expect(await cols.intakeDrafts.findAll({ accountId: member.accountId })).toHaveLength(0);
    expect(await cols.photos.findAll({ profileId: s1.profileId })).toHaveLength(0);
    expect(await cols.privacyRequests.findAll({ accountId: member.accountId })).toHaveLength(0);
    expect(await cols.dataExports.findAll({ id: exp.exportId! })).toHaveLength(0);
  });
});
