import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  confirmEmailVerificationToken,
  ConflictError,
  createMemberPrivacyRequest,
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
} from "@/server/dal";
import { accounts, cases, intakeDrafts, photos } from "@/server/db/schema";
import { encryptField, generateId, hmacKeyedHash } from "@/server/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function createMember(db: TestDbHarness["conn"]["db"], phone = "+919876543210"): MemberPrincipal {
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

describe("Phase 3B Member Intake, Stage 2 Consents, Identity Lock & DPDP Privacy", () => {
  it("encrypts Stage 1 drafts, keeps dashboard within <= 4 SQL queries, enforces Stage 2 category consents & identity lock", () => {
    const h = createTestDbHarness();
    harness = h;
    const { db, sqlite } = h.conn;
    const member = createMember(db);

    // 1. Stage 1 encrypted draft autosave
    const savedDraft = saveIntakeDraft(member, {
      step: 2,
      data: { subjectName: "Ananya Reddy", dobIso: "1999-05-12" },
      db,
    });
    const rawDraftRow = db
      .select()
      .from(intakeDrafts)
      .where(eq(intakeDrafts.id, savedDraft.draftId))
      .get();
    expect(rawDraftRow?.dataEnc.toString("utf8")).not.toContain("Ananya Reddy");
    expect(getLatestIntakeDraft(member, { db })?.data.subjectName).toBe("Ananya Reddy");

    // 2. Submit Stage 1 intake
    const s1 = submitStage1Case(member, {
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

    // 3. Dashboard SQL query budget <= 4
    let sqlCount = 0;
    const origPrepare = sqlite.prepare.bind(sqlite);
    sqlite.prepare = ((source: string) => {
      sqlCount += 1;
      return origPrepare(source);
    }) as typeof sqlite.prepare;

    const dash = getMemberDashboard(member, { db });
    sqlite.prepare = origPrepare;
    expect(sqlCount).toBeLessThanOrEqual(4);
    expect(dash.profiles).toHaveLength(1);
    expect(dash.profiles[0]!.refCode).toBe(s1.refCode);

    // 4. Advance case to Stage2Open (simulating post-verification + fee)
    db.update(cases)
      .set({ state: "Stage2Open", version: 5 })
      .where(eq(cases.id, s1.caseId))
      .run();

    // FR-050: Cannot save horoscope/income/family without category consent
    expect(() =>
      saveStage2Biodata(member, s1.profileId, {
        gotra: "Bharadwaja",
        annualIncome: "15 LPA",
        preferences: { ageMin: 24, ageMax: 30, maritalStatuses: ["never_married"] },
        db,
      }),
    ).toThrow(ValidationError);

    // FR-051: Cannot alter identity (subjectName/gender/dobIso) after ConsentVerified/Stage2Open
    expect(() =>
      saveStage2Biodata(member, s1.profileId, {
        subjectName: "Tampered Name",
        preferences: { ageMin: 24, ageMax: 30, maritalStatuses: ["never_married"] },
        grantCategoryConsents: ["cat_religion", "cat_caste"],
        db,
      }),
    ).toThrow(ConflictError);

    // T17 submission enforces minimum 2 photos before leaving Stage2Open
    expect(() =>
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
    ).toThrow(ConflictError);

    // Seed 2 profile photos (approved/clean) to allow Stage2Received submission
    const now = Date.now();
    for (let i = 0; i < 2; i += 1) {
      db.insert(photos)
        .values({
          id: `ph_${i}_${s1.profileId}`,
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
          rightsDeclaredAt: now,
          createdAt: now,
        })
        .run();
    }

    // Save validly with explicit category consents -> defaults visibility to staff_only (FR-049)
    const stage2Res = saveStage2Biodata(member, s1.profileId, {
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

    const detail = getMemberProfileDetail(member, s1.profileId, { db });
    expect(detail.visibility.horoscope).toBe("staff_only");
    expect(detail.visibility.income).toBe("staff_only");
    expect(detail.caseInfo?.state).toBe("Stage2Received");

    // 5. Email verification (FR-024) + DPDP encrypted data export + IDOR check
    const emailReq = requestAccountEmailVerification(member, "ananya@example.com", { db });
    confirmEmailVerificationToken(member, emailReq.verificationToken, { db });
    const acctAfterEmail = db
      .select({ emailVerifiedAt: accounts.emailVerifiedAt })
      .from(accounts)
      .where(eq(accounts.id, member.accountId))
      .get();
    expect(acctAfterEmail?.emailVerifiedAt).toBeTruthy();

    const exp = createMemberPrivacyRequest(member, {
      kind: "export",
      db,
      filesDir: h.filesDir,
    });
    expect(exp.exportId).toBeTruthy();

    const downloaded = downloadMemberDataExport(member, exp.exportId!, {
      db,
      filesDir: h.filesDir,
    });
    expect(downloaded.content).toContain("Ananya Reddy");

    const otherMember = createMember(db, "+919111111111");
    expect(() =>
      downloadMemberDataExport(otherMember, exp.exportId!, {
        db,
        filesDir: h.filesDir,
      }),
    ).toThrow(NotFoundError);

    expect(() =>
      createMemberPrivacyRequest(member, {
        kind: "delete_account",
        confirmationText: "NOPE",
        db,
      }),
    ).toThrow(ValidationError);
  });
});
