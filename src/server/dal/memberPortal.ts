import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getEnv } from "@/server/config/env";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  accounts,
  callbackRequests,
  cases,
  caseTransitions,
  consentRecords,
  dataExports,
  documents,
  emailVerificationTokens,
  intakeDrafts,
  notifications,
  partnerPreferences,
  photos,
  privacyRequests,
  profileBiodata,
  profiles,
  profileVisibility,
  riskFlags,
  staffAlerts,
  suggestions,
} from "@/server/db/schema";
import { signFileAccessUrl } from "@/server/services/uploadPipeline";
import {
  decryptField,
  encryptField,
  generateId,
  generateOpaqueToken,
  hmacKeyedHash,
  sha256Token,
} from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { transitionCaseState } from "./cases";
import { getLatestConsentStatus, recordConsent, type ConsentType } from "./consents";
import { consumeDurableRateLimit } from "./rateLimit";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type MemberPrincipal,
  type Principal,
} from "./types";

const POST_CONSENT_IDENTITY_LOCK_STATES = new Set([
  "ConsentVerified",
  "PaymentPending",
  "PaymentConfirmed",
  "Approved",
  "Stage2Open",
  "Stage2Received",
  "UnderReview",
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
]);

const STAGE2_EDITABLE_STATES = new Set([
  "Stage2Open",
  "Stage2Received",
  "UnderReview",
  "Active",
]);

const DEFAULT_VISIBILITY_GROUPS = [
  "religion",
  "caste",
  "horoscope",
  "income",
  "family",
  "photos",
  "contact",
] as const;

export type VisibilityGroup = (typeof DEFAULT_VISIBILITY_GROUPS)[number];
export type VisibilityLevel = "staff_only" | "after_mutual_consent";

export interface MemberDashboardSummary {
  profiles: Array<{
    profileId: string;
    subjectName: string;
    relationship: string;
    gender: string;
    maritalStatus: string;
    pausedAt: number | null;
    showcasePublic: boolean;
    completionPercent: number;
    caseId: string | null;
    refCode: string | null;
    caseState: string | null;
    closedOutcome: string | null;
    caseVersion: number | null;
    openSuggestionsCount: number;
    hasOpenCallback: boolean;
    updatedAt: number;
  }>;
  unreadNotificationsCount: number;
}

/**
 * Member dashboard loader — strictly bounded to <= 4 SQL queries (DATABASE_SCHEMA §5.1).
 */
export function getMemberDashboard(
  principal: MemberPrincipal,
  options: { db?: AppDb } = {},
): MemberDashboardSummary {
  const db = options.db ?? getDbConnection().db;

  // Query 1: Profiles JOIN latest/open cases + completion subqueries
  const profileRows = db
    .select({
      profileId: profiles.id,
      subjectName: profiles.subjectName,
      relationship: profiles.relationship,
      gender: profiles.gender,
      maritalStatus: profiles.maritalStatus,
      pausedAt: profiles.pausedAt,
      showcasePublic: profiles.showcasePublic,
      educationSummary: profiles.educationSummary,
      occupationSummary: profiles.occupationSummary,
      heightCm: profiles.heightCm,
      hasBiodata: sql<number>`EXISTS(SELECT 1 FROM profile_biodata pb WHERE pb.profile_id = ${profiles.id})`,
      hasPreferences: sql<number>`EXISTS(SELECT 1 FROM partner_preferences pp WHERE pp.profile_id = ${profiles.id})`,
      photoCount: sql<number>`(SELECT count(*) FROM photos ph WHERE ph.profile_id = ${profiles.id} AND ph.deleted_at IS NULL)`,
      caseId: cases.id,
      refCode: cases.refCode,
      caseState: cases.state,
      closedOutcome: cases.closedOutcome,
      caseVersion: cases.version,
      updatedAt: profiles.updatedAt,
    })
    .from(profiles)
    .leftJoin(cases, eq(profiles.currentCaseId, cases.id))
    .where(and(eq(profiles.accountId, principal.accountId), isNull(profiles.deletedAt)))
    .orderBy(desc(profiles.updatedAt))
    .all();

  // Query 2: Unread in-app notification count
  const unreadRow = db
    .select({ count: sql<number>`count(*)` })
    .from(notifications)
    .where(
      and(
        eq(notifications.accountId, principal.accountId),
        eq(notifications.channel, "in_app"),
        isNull(notifications.readAt),
      ),
    )
    .get();

  // Query 3: Open suggestions grouped by case
  const suggestionCounts = db
    .select({
      caseId: suggestions.caseId,
      count: sql<number>`count(*)`,
    })
    .from(suggestions)
    .innerJoin(cases, eq(suggestions.caseId, cases.id))
    .where(
      and(
        eq(cases.accountId, principal.accountId),
        eq(suggestions.status, "sent"),
      ),
    )
    .groupBy(suggestions.caseId)
    .all();

  const suggMap = new Map(suggestionCounts.map((r) => [r.caseId, Number(r.count)]));

  // Query 4: Open callback requests for account
  const openCallbacks = db
    .select({ caseId: callbackRequests.caseId })
    .from(callbackRequests)
    .where(
      and(
        eq(callbackRequests.accountId, principal.accountId),
        isNull(callbackRequests.handledAt),
      ),
    )
    .all();
  const cbSet = new Set(openCallbacks.map((c) => c.caseId));

  return {
    profiles: profileRows.map((row) => {
      let score = 25; // Stage 1 basics saved
      if (row.educationSummary && row.occupationSummary) score += 15;
      if (row.heightCm) score += 10;
      if (row.hasBiodata) score += 20;
      if (row.hasPreferences) score += 15;
      if (Number(row.photoCount) >= 1) score += 15;
      return {
        profileId: row.profileId,
        subjectName: row.subjectName,
        relationship: row.relationship,
        gender: row.gender,
        maritalStatus: row.maritalStatus,
        pausedAt: row.pausedAt,
        showcasePublic: Boolean(row.showcasePublic),
        completionPercent: Math.min(100, score),
        caseId: row.caseId,
        refCode: row.refCode,
        caseState: row.caseState,
        closedOutcome: row.closedOutcome,
        caseVersion: row.caseVersion,
        openSuggestionsCount: row.caseId ? (suggMap.get(row.caseId) ?? 0) : 0,
        hasOpenCallback: row.caseId ? cbSet.has(row.caseId) : false,
        updatedAt: row.updatedAt,
      };
    }),
    unreadNotificationsCount: Number(unreadRow?.count ?? 0),
  };
}

export function saveIntakeDraft(
  principal: MemberPrincipal,
  input: {
    draftId?: string | null;
    profileId?: string | null;
    step: number;
    data: Record<string, unknown>;
    now?: number;
    db?: AppDb;
  },
): { draftId: string; updatedAt: number } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const expiresAt = now + 90 * 24 * 60 * 60 * 1000;
  const draftId = input.draftId?.trim() || generateId();

  const existing = db
    .select({ id: intakeDrafts.id, accountId: intakeDrafts.accountId })
    .from(intakeDrafts)
    .where(eq(intakeDrafts.id, draftId))
    .get();

  if (existing && existing.accountId !== principal.accountId) {
    throw new NotFoundError("Draft not found");
  }

  const serialized = JSON.stringify(input.data);
  const enc = encryptField("intake_drafts", "data_enc", draftId, serialized);

  if (existing) {
    db.update(intakeDrafts)
      .set({
        step: input.step,
        dataEnc: enc,
        updatedAt: now,
        expiresAt,
      })
      .where(eq(intakeDrafts.id, draftId))
      .run();
  } else {
    db.insert(intakeDrafts)
      .values({
        id: draftId,
        accountId: principal.accountId,
        profileId: input.profileId ?? null,
        step: input.step,
        dataEnc: enc,
        updatedAt: now,
        expiresAt,
      })
      .run();
  }

  return { draftId, updatedAt: now };
}

export function getLatestIntakeDraft(
  principal: MemberPrincipal,
  options: { db?: AppDb } = {},
): { draftId: string; step: number; data: Record<string, unknown>; updatedAt: number } | null {
  const db = options.db ?? getDbConnection().db;
  const row = db
    .select()
    .from(intakeDrafts)
    .where(eq(intakeDrafts.accountId, principal.accountId))
    .orderBy(desc(intakeDrafts.updatedAt))
    .limit(1)
    .get();

  if (!row) return null;
  const raw = decryptField("intake_drafts", "data_enc", row.id, row.dataEnc);
  return {
    draftId: row.id,
    step: row.step,
    data: JSON.parse(raw) as Record<string, unknown>,
    updatedAt: row.updatedAt,
  };
}

export function deleteIntakeDraft(
  principal: MemberPrincipal,
  draftId: string,
  options: { db?: AppDb } = {},
): void {
  const db = options.db ?? getDbConnection().db;
  db.delete(intakeDrafts)
    .where(and(eq(intakeDrafts.id, draftId), eq(intakeDrafts.accountId, principal.accountId)))
    .run();
}

export function getMemberProfileDetail(
  principal: MemberPrincipal,
  profileId: string,
  options: { db?: AppDb; now?: number } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const profileRow = db
    .select()
    .from(profiles)
    .where(
      and(
        eq(profiles.id, profileId),
        eq(profiles.accountId, principal.accountId),
        isNull(profiles.deletedAt),
      ),
    )
    .get();

  if (!profileRow) {
    throw new NotFoundError("Profile not found");
  }

  const caseRow = profileRow.currentCaseId
    ? db.select().from(cases).where(eq(cases.id, profileRow.currentCaseId)).get()
    : null;

  const transitions = caseRow
    ? db
        .select({
          id: caseTransitions.id,
          fromState: caseTransitions.fromState,
          toState: caseTransitions.toState,
          transitionId: caseTransitions.transitionId,
          createdAt: caseTransitions.createdAt,
        })
        .from(caseTransitions)
        .where(eq(caseTransitions.caseId, caseRow.id))
        .orderBy(desc(caseTransitions.createdAt))
        .all()
    : [];

  const biodataRow = db
    .select()
    .from(profileBiodata)
    .where(eq(profileBiodata.profileId, profileId))
    .get();

  const prefRow = db
    .select()
    .from(partnerPreferences)
    .where(eq(partnerPreferences.profileId, profileId))
    .get();

  const visRows = db
    .select()
    .from(profileVisibility)
    .where(eq(profileVisibility.profileId, profileId))
    .all();
  const visibility: Record<VisibilityGroup, VisibilityLevel> = {
    religion: "staff_only",
    caste: "staff_only",
    horoscope: "staff_only",
    income: "staff_only",
    family: "staff_only",
    photos: "staff_only",
    contact: "staff_only",
  };
  for (const v of visRows) {
    if (v.fieldGroup in visibility) {
      visibility[v.fieldGroup as VisibilityGroup] = v.level as VisibilityLevel;
    }
  }

  const consentTypes: ConsentType[] = [
    "cat_religion",
    "cat_caste",
    "cat_horoscope",
    "cat_photos",
    "cat_income",
    "cat_family",
    "listing",
    "share_details",
    "public_showcase",
  ];
  const consents: Record<string, boolean> = {};
  for (const ct of consentTypes) {
    const latest = getLatestConsentStatus(principal, profileId, ct, "", { db });
    consents[ct] = latest?.status === "granted";
  }

  const photoRows = db
    .select({
      id: photos.id,
      mime: photos.mime,
      width: photos.width,
      height: photos.height,
      isPrimary: photos.isPrimary,
      moderationStatus: photos.moderationStatus,
      rejectionReason: photos.rejectionReason,
      createdAt: photos.createdAt,
    })
    .from(photos)
    .where(and(eq(photos.profileId, profileId), isNull(photos.deletedAt)))
    .all();

  const docRows = db
    .select({
      id: documents.id,
      kind: documents.kind,
      pageCount: documents.pageCount,
      avStatus: documents.avStatus,
      moderationStatus: documents.moderationStatus,
      rejectionReason: documents.rejectionReason,
      createdAt: documents.createdAt,
    })
    .from(documents)
    .where(and(eq(documents.profileId, profileId), isNull(documents.deletedAt)))
    .all();

  const dobIso = decryptField("profiles", "dob_enc", profileRow.id, profileRow.dobEnc);

  const decryptOpt = (col: string, buf: Buffer | null | undefined) =>
    buf ? decryptField("profile_biodata", col, profileRow.id, buf) : null;

  return {
    profile: {
      id: profileRow.id,
      relationship: profileRow.relationship,
      subjectName: profileRow.subjectName,
      gender: profileRow.gender,
      dobIso,
      maritalStatus: profileRow.maritalStatus,
      heightCm: profileRow.heightCm,
      religionId: profileRow.religionId,
      casteId: profileRow.casteId,
      denominationId: profileRow.denominationId,
      communityOther: profileRow.communityOther,
      stateId: profileRow.stateId,
      cityId: profileRow.cityId,
      educationSummary: profileRow.educationSummary,
      occupationSummary: profileRow.occupationSummary,
      diet: profileRow.diet,
      smoke: profileRow.smoking,
      drink: profileRow.drinking,
      motherTongueId: profileRow.motherTongueId,
      pausedAt: profileRow.pausedAt,
      showcasePublic: Boolean(profileRow.showcasePublic),
      identityLocked: caseRow ? POST_CONSENT_IDENTITY_LOCK_STATES.has(caseRow.state) : false,
    },
    caseInfo: caseRow
      ? {
          id: caseRow.id,
          refCode: caseRow.refCode,
          state: caseRow.state,
          version: caseRow.version,
          closedOutcome: caseRow.closedOutcome,
          stage2Editable: STAGE2_EDITABLE_STATES.has(caseRow.state),
          transitions,
        }
      : null,
    biodata: biodataRow
      ? {
          fullName: biodataRow.fullName,
          weightKg: biodataRow.weightKg,
          complexion: biodataRow.complexion,
          bodyType: biodataRow.bodyType,
          disabilityNote: decryptOpt("disability_note_enc", biodataRow.disabilityNoteEnc),
          languagesKnown: biodataRow.languagesKnown
            ? (JSON.parse(biodataRow.languagesKnown) as string[])
            : [],
          childrenCount: biodataRow.childrenCount,
          hobbies: biodataRow.hobbies,
          birthTimePlace: decryptOpt("birth_time_place_enc", biodataRow.birthTimePlaceEnc),
          gotra: decryptOpt("gotra_enc", biodataRow.gotraEnc),
          nakshatra: decryptOpt("nakshatra_enc", biodataRow.nakshatraEnc),
          rashi: decryptOpt("rashi_enc", biodataRow.rashiEnc),
          dosham: decryptOpt("dosham_enc", biodataRow.doshamEnc),
          churchDiocese: biodataRow.churchDiocese,
          highestQualificationId: biodataRow.highestQualificationId,
          institution: biodataRow.institution,
          additionalQualifications: biodataRow.additionalQualifications,
          designation: biodataRow.designation,
          employer: biodataRow.employer,
          employmentType: biodataRow.employmentType,
          workCityId: biodataRow.workCityId,
          annualIncome: decryptOpt("annual_income_enc", biodataRow.annualIncomeEnc),
          family: decryptOpt("family_enc", biodataRow.familyEnc)
            ? (JSON.parse(decryptOpt("family_enc", biodataRow.familyEnc)!) as Record<
                string,
                string
              >)
            : null,
          familyContactPhone: decryptOpt(
            "family_contact_phone_enc",
            biodataRow.familyContactPhoneEnc,
          ),
          alternatePhone: decryptOpt("alternate_phone_enc", biodataRow.alternatePhoneEnc),
          address: decryptOpt("address_enc", biodataRow.addressEnc),
          hasPendingChanges: Boolean(biodataRow.pendingChangesEnc),
        }
      : null,
    preferences: prefRow
      ? {
          ageMin: prefRow.ageMin,
          ageMax: prefRow.ageMax,
          heightMinCm: prefRow.heightMinCm,
          heightMaxCm: prefRow.heightMaxCm,
          maritalStatuses: JSON.parse(prefRow.maritalStatuses) as string[],
          religionIds: prefRow.religionIds ? (JSON.parse(prefRow.religionIds) as string[]) : [],
          casteIds: prefRow.casteIds ? (JSON.parse(prefRow.casteIds) as string[]) : [],
          denominationIds: prefRow.denominationIds
            ? (JSON.parse(prefRow.denominationIds) as string[])
            : [],
          educationMinRank: prefRow.educationMinRank,
          occupationIds: prefRow.occupationIds
            ? (JSON.parse(prefRow.occupationIds) as string[])
            : [],
          stateIds: prefRow.stateIds ? (JSON.parse(prefRow.stateIds) as string[]) : [],
          cityIds: prefRow.cityIds ? (JSON.parse(prefRow.cityIds) as string[]) : [],
          diets: prefRow.diets ? (JSON.parse(prefRow.diets) as string[]) : [],
          strictFlags: JSON.parse(prefRow.strictFlags) as Record<string, boolean>,
          otherExpectations: prefRow.otherExpectations,
        }
      : null,
    visibility,
    consents,
    photos: photoRows.map((p) => ({
      ...p,
      thumbUrl: signFileAccessUrl(p.id, principal.sessionId, "thumb", 300, now).url,
    })),
    documents: docRows.map((d) => ({
      ...d,
      page1Url: signFileAccessUrl(d.id, principal.sessionId, "page_1", 300, now).url,
    })),
  };
}

export interface Stage2BiodataInput {
  // Profile summary additions
  heightCm?: number | null;
  diet?: string | null;
  smoke?: string | null;
  drink?: string | null;
  motherTongueId?: string | null;
  religionId?: string;
  casteId?: string | null;
  denominationId?: string | null;
  communityOther?: string | null;
  educationSummary?: string | null;
  occupationSummary?: string | null;
  // Identity edit guard test fields (blocked after ConsentVerified)
  subjectName?: string | null;
  gender?: "male" | "female" | null;
  dobIso?: string | null;
  // Detailed biodata
  fullName?: string | null;
  weightKg?: number | null;
  complexion?: string | null;
  bodyType?: string | null;
  disabilityNote?: string | null;
  languagesKnown?: string[];
  childrenCount?: number | null;
  hobbies?: string | null;
  birthTimePlace?: string | null;
  gotra?: string | null;
  nakshatra?: string | null;
  rashi?: string | null;
  dosham?: string | null;
  churchDiocese?: string | null;
  highestQualificationId?: string | null;
  institution?: string | null;
  additionalQualifications?: string | null;
  designation?: string | null;
  employer?: string | null;
  employmentType?: string | null;
  workCityId?: string | null;
  annualIncome?: string | null;
  family?: {
    fatherOccupation?: string;
    motherOccupation?: string;
    siblings?: string;
    nativePlace?: string;
    familyValues?: string;
  } | null;
  familyContactPhone?: string | null;
  alternatePhone?: string | null;
  address?: string | null;
  // Partner preferences
  preferences: {
    ageMin: number;
    ageMax: number;
    heightMinCm?: number | null;
    heightMaxCm?: number | null;
    maritalStatuses: string[];
    religionIds?: string[];
    casteIds?: string[];
    denominationIds?: string[];
    educationMinRank?: number | null;
    occupationIds?: string[];
    stateIds?: string[];
    cityIds?: string[];
    diets?: string[];
    strictFlags?: Record<string, boolean>;
    otherExpectations?: string | null;
  };
  // Visibility toggles (FR-049)
  visibility?: Partial<Record<VisibilityGroup, VisibilityLevel>>;
  // Sensitive category consents (FR-050)
  grantCategoryConsents?: Array<
    "cat_religion" | "cat_caste" | "cat_horoscope" | "cat_photos" | "cat_income" | "cat_family"
  >;
  showcasePublic?: boolean;
  noticeVersion?: string;
  submitForReview?: boolean;
  expectedCaseVersion?: number;
  now?: number;
  db?: AppDb;
}

/**
 * Saves Stage 2 biodata, partner preferences, and visibility rules.
 * - FR-049: Defaults all visibility groups to `staff_only`.
 * - FR-050: Enforces logged category consent before saving sensitive attributes (religion/caste/horoscope/income/family).
 * - FR-051: Blocks identity field changes (`subjectName`, `gender`, `dobIso`) after `ConsentVerified`.
 * - FR-052: When case is `Active`, stages moderated edits into `pendingChangesEnc` instead of silent live overwrite.
 */
export function saveStage2Biodata(
  principal: MemberPrincipal,
  profileId: string,
  input: Stage2BiodataInput,
): { saved: true; stagedForReview: boolean; submittedToStage2Received: boolean } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const profileRow = db
    .select()
    .from(profiles)
    .where(
      and(
        eq(profiles.id, profileId),
        eq(profiles.accountId, principal.accountId),
        isNull(profiles.deletedAt),
      ),
    )
    .get();
  if (!profileRow) throw new NotFoundError("Profile not found");

  const caseRow = profileRow.currentCaseId
    ? db.select().from(cases).where(eq(cases.id, profileRow.currentCaseId)).get()
    : undefined;
  if (!caseRow || !STAGE2_EDITABLE_STATES.has(caseRow.state)) {
    throw new ConflictError(
      "Stage 2 biodata can only be edited once registration desk opens Stage 2",
    );
  }

  // FR-051: Identity lock after ConsentVerified
  if (POST_CONSENT_IDENTITY_LOCK_STATES.has(caseRow.state)) {
    const existingDob = decryptField("profiles", "dob_enc", profileRow.id, profileRow.dobEnc);
    if (
      (input.subjectName && input.subjectName.trim() !== profileRow.subjectName) ||
      (input.gender && input.gender !== profileRow.gender) ||
      (input.dobIso && input.dobIso !== existingDob)
    ) {
      throw new ConflictError(
        "Name, gender, and date of birth are locked after verification. Use Privacy & Data to request a correction.",
      );
    }
  }

  const noticeVer = input.noticeVersion ?? "2026.1";

  let stagedForReview = false;
  let submittedToStage2Received = false;

  db.transaction((tx) => {
    // Grant explicitly checked sensitive category consents
    if (input.grantCategoryConsents?.length) {
      const givenBy = profileRow.relationship === "self" ? "subject" : "submitter";
      for (const ct of input.grantCategoryConsents) {
        recordConsent(principal, {
          profileId,
          caseId: caseRow.id,
          consentType: ct,
          status: "granted",
          givenBy,
          method: "in_app",
          noticeVersion: noticeVer,
          purposeCode: "stage2_biodata",
          now,
          db: tx,
        });
      }
    }

    const hasConsent = (ct: ConsentType) =>
      getLatestConsentStatus(principal, profileId, ct, "", { db: tx })?.status === "granted";

    // FR-050: Require granular consent per sensitive category present
    const hasHoroscopeData = Boolean(
      input.birthTimePlace?.trim() ||
        input.gotra?.trim() ||
        input.nakshatra?.trim() ||
        input.rashi?.trim() ||
        input.dosham?.trim(),
    );
    if (hasHoroscopeData && !hasConsent("cat_horoscope")) {
      throw new ValidationError(
        "Horoscope details require explicit category consent (cat_horoscope) first.",
      );
    }
    if (input.annualIncome?.trim() && !hasConsent("cat_income")) {
      throw new ValidationError(
        "Income details require explicit category consent (cat_income) first.",
      );
    }
    const hasFamilyData = Boolean(
      input.family &&
        Object.values(input.family).some((v) => typeof v === "string" && v.trim().length > 0),
    );
    if ((hasFamilyData || input.familyContactPhone?.trim()) && !hasConsent("cat_family")) {
      throw new ValidationError(
        "Family details require explicit category consent (cat_family) first.",
      );
    }
    const effectiveReligionId = input.religionId ?? profileRow.religionId;
    const effectiveCasteId =
      input.casteId !== undefined ? input.casteId : profileRow.casteId;
    const effectiveDenominationId =
      input.denominationId !== undefined ? input.denominationId : profileRow.denominationId;
    const effectiveCommunityOther =
      input.communityOther !== undefined ? input.communityOther : profileRow.communityOther;

    if (effectiveReligionId && !hasConsent("cat_religion")) {
      throw new ValidationError(
        "Religion data processing requires explicit category consent (cat_religion).",
      );
    }
    if ((effectiveCasteId || effectiveDenominationId) && !hasConsent("cat_caste")) {
      throw new ValidationError(
        "Community/caste/denomination processing requires explicit category consent (cat_caste).",
      );
    }

    // Validate partner preferences bounds
    if (
      input.preferences.ageMin < 18 ||
      input.preferences.ageMax > 85 ||
      input.preferences.ageMin > input.preferences.ageMax
    ) {
      throw new ValidationError("Partner age range must be between 18 and 85 (min <= max).");
    }

    if (caseRow.state === "Active") {
      // FR-052: Queue edit diff for staff review rather than overwriting moderated live biodata
      stagedForReview = true;
      const diffPayload = JSON.stringify({
        submittedAt: now,
        changes: {
          heightCm: input.heightCm ?? null,
          diet: input.diet ?? null,
          smoke: input.smoke ?? null,
          drink: input.drink ?? null,
          religionId: effectiveReligionId,
          casteId: effectiveCasteId ?? null,
          denominationId: effectiveDenominationId ?? null,
          communityOther: effectiveCommunityOther ?? null,
          educationSummary: input.educationSummary ?? null,
          occupationSummary: input.occupationSummary ?? null,
          fullName: input.fullName ?? null,
          designation: input.designation ?? null,
          employer: input.employer ?? null,
          annualIncome: input.annualIncome ?? null,
          family: input.family ?? null,
        },
      });
      tx.update(profileBiodata)
        .set({
          pendingChangesEnc: encryptField(
            "profile_biodata",
            "pending_changes_enc",
            profileId,
            diffPayload,
          ),
          updatedAt: now,
        })
        .where(eq(profileBiodata.profileId, profileId))
        .run();
    } else {
      tx.update(profiles)
        .set({
          heightCm: input.heightCm ?? profileRow.heightCm,
          diet: input.diet ?? profileRow.diet,
          smoking: input.smoke ?? profileRow.smoking,
          drinking: input.drink ?? profileRow.drinking,
          motherTongueId: input.motherTongueId ?? profileRow.motherTongueId,
          religionId: effectiveReligionId,
          casteId: effectiveCasteId ?? null,
          denominationId: effectiveDenominationId ?? null,
          communityOther: effectiveCommunityOther?.trim() || null,
          educationSummary: input.educationSummary ?? profileRow.educationSummary,
          occupationSummary: input.occupationSummary ?? profileRow.occupationSummary,
          updatedAt: now,
        })
        .where(eq(profiles.id, profileId))
        .run();

      const encOpt = (col: string, val: string | null | undefined) =>
        val && val.trim().length > 0
          ? encryptField("profile_biodata", col, profileId, val.trim())
          : null;

      const existingBio = tx
        .select({ profileId: profileBiodata.profileId })
        .from(profileBiodata)
        .where(eq(profileBiodata.profileId, profileId))
        .get();

      const bioValues = {
        profileId,
        fullName: input.fullName?.trim() || null,
        weightKg: input.weightKg ?? null,
        complexion: input.complexion?.trim() || null,
        bodyType: input.bodyType?.trim() || null,
        disabilityNoteEnc: encOpt("disability_note_enc", input.disabilityNote),
        languagesKnown: input.languagesKnown ? JSON.stringify(input.languagesKnown) : null,
        childrenCount: input.childrenCount ?? null,
        hobbies: input.hobbies?.trim() || null,
        birthTimePlaceEnc: encOpt("birth_time_place_enc", input.birthTimePlace),
        gotraEnc: encOpt("gotra_enc", input.gotra),
        nakshatraEnc: encOpt("nakshatra_enc", input.nakshatra),
        rashiEnc: encOpt("rashi_enc", input.rashi),
        doshamEnc: encOpt("dosham_enc", input.dosham),
        churchDiocese: input.churchDiocese?.trim() || null,
        highestQualificationId: input.highestQualificationId || null,
        institution: input.institution?.trim() || null,
        additionalQualifications: input.additionalQualifications?.trim() || null,
        designation: input.designation?.trim() || null,
        employer: input.employer?.trim() || null,
        employmentType: input.employmentType || null,
        workCityId: input.workCityId || null,
        annualIncomeEnc: encOpt("annual_income_enc", input.annualIncome),
        familyEnc: hasFamilyData
          ? encryptField("profile_biodata", "family_enc", profileId, JSON.stringify(input.family))
          : null,
        familyContactPhoneEnc: encOpt("family_contact_phone_enc", input.familyContactPhone),
        alternatePhoneEnc: encOpt("alternate_phone_enc", input.alternatePhone),
        addressEnc: encOpt("address_enc", input.address),
        submittedAt: input.submitForReview ? now : undefined,
        updatedAt: now,
      };

      if (existingBio) {
        tx.update(profileBiodata)
          .set(bioValues)
          .where(eq(profileBiodata.profileId, profileId))
          .run();
      } else {
        tx.insert(profileBiodata).values(bioValues).run();
      }
    }

    // Save partner preferences
    const existingPref = tx
      .select({ profileId: partnerPreferences.profileId })
      .from(partnerPreferences)
      .where(eq(partnerPreferences.profileId, profileId))
      .get();

    const prefValues = {
      profileId,
      ageMin: input.preferences.ageMin,
      ageMax: input.preferences.ageMax,
      heightMinCm: input.preferences.heightMinCm ?? null,
      heightMaxCm: input.preferences.heightMaxCm ?? null,
      maritalStatuses: JSON.stringify(
        input.preferences.maritalStatuses.length
          ? input.preferences.maritalStatuses
          : ["never_married"],
      ),
      religionIds: input.preferences.religionIds?.length
        ? JSON.stringify(input.preferences.religionIds)
        : null,
      casteIds: input.preferences.casteIds?.length
        ? JSON.stringify(input.preferences.casteIds)
        : null,
      denominationIds: input.preferences.denominationIds?.length
        ? JSON.stringify(input.preferences.denominationIds)
        : null,
      educationMinRank: input.preferences.educationMinRank ?? null,
      occupationIds: input.preferences.occupationIds?.length
        ? JSON.stringify(input.preferences.occupationIds)
        : null,
      stateIds: input.preferences.stateIds?.length
        ? JSON.stringify(input.preferences.stateIds)
        : null,
      cityIds: input.preferences.cityIds?.length
        ? JSON.stringify(input.preferences.cityIds)
        : null,
      diets: input.preferences.diets?.length ? JSON.stringify(input.preferences.diets) : null,
      strictFlags: JSON.stringify(input.preferences.strictFlags ?? {}),
      otherExpectations: input.preferences.otherExpectations?.trim() || null,
      updatedAt: now,
    };

    if (existingPref) {
      tx.update(partnerPreferences)
        .set(prefValues)
        .where(eq(partnerPreferences.profileId, profileId))
        .run();
    } else {
      tx.insert(partnerPreferences).values(prefValues).run();
    }

    // Visibility defaults to staff_only (FR-049)
    for (const grp of DEFAULT_VISIBILITY_GROUPS) {
      const level = input.visibility?.[grp] ?? "staff_only";
      tx.insert(profileVisibility)
        .values({
          profileId,
          fieldGroup: grp,
          level,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [profileVisibility.profileId, profileVisibility.fieldGroup],
          set: { level, updatedAt: now },
        })
        .run();
    }

    // Explicit public showcase opt-in consent
    if (typeof input.showcasePublic === "boolean") {
      const nextFlag = input.showcasePublic ? 1 : 0;
      if (nextFlag !== profileRow.showcasePublic) {
        tx.update(profiles)
          .set({ showcasePublic: nextFlag, updatedAt: now })
          .where(eq(profiles.id, profileId))
          .run();
        recordConsent(principal, {
          profileId,
          caseId: caseRow.id,
          consentType: "public_showcase",
          status: input.showcasePublic ? "granted" : "withdrawn",
          givenBy: profileRow.relationship === "self" ? "subject" : "submitter",
          method: "in_app",
          noticeVersion: noticeVer,
          purposeCode: "featured_public_showcase",
          now,
          db: tx,
        });
      }
    }

    writeAuditInTx(principal, tx, {
      action: stagedForReview ? "profile.stage2_pending_edit" : "profile.stage2_save",
      entityType: "profile",
      entityId: profileId,
      caseId: caseRow.id,
      outcome: "success",
    });

    if (input.submitForReview && caseRow.state === "Stage2Open") {
      transitionCaseState(principal, {
        caseId: caseRow.id,
        toState: "Stage2Received",
        transitionId: "T17",
        expectedVersion: input.expectedCaseVersion ?? caseRow.version,
        notes: "Member submitted Stage 2 biodata",
        now,
        db: tx,
      });
      submittedToStage2Received = true;
    }
  });

  return { saved: true, stagedForReview, submittedToStage2Received };
}

export function requestCaseCallback(
  principal: MemberPrincipal,
  caseId: string,
  input: { windowStart: number; windowEnd: number; now?: number; db?: AppDb },
): { id: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const caseRow = db
    .select({ id: cases.id, accountId: cases.accountId, state: cases.state })
    .from(cases)
    .where(and(eq(cases.id, caseId), eq(cases.accountId, principal.accountId)))
    .get();
  if (!caseRow || caseRow.state === "Closed") {
    throw new NotFoundError("Open case not found");
  }
  if (input.windowEnd <= input.windowStart) {
    throw new ValidationError("Callback window end must be after start");
  }

  const existingOpen = db
    .select({ id: callbackRequests.id })
    .from(callbackRequests)
    .where(and(eq(callbackRequests.caseId, caseId), isNull(callbackRequests.handledAt)))
    .get();
  if (existingOpen) {
    throw new ConflictError("A callback request is already open for this case");
  }

  const id = generateId();
  db.transaction((tx) => {
    tx.insert(callbackRequests)
      .values({
        id,
        caseId,
        accountId: principal.accountId,
        windowStart: input.windowStart,
        windowEnd: input.windowEnd,
        createdAt: now,
      })
      .run();

    tx.update(cases)
      .set({ nextCallbackAt: input.windowStart, updatedAt: now })
      .where(eq(cases.id, caseId))
      .run();

    writeAuditInTx(principal, tx, {
      action: "case.callback_request",
      entityType: "case",
      entityId: caseId,
      caseId,
      outcome: "success",
    });
  });

  return { id };
}

export function toggleProfilePause(
  principal: MemberPrincipal,
  profileId: string,
  paused: boolean,
  options: { now?: number; db?: AppDb } = {},
): { pausedAt: number | null } {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const profileRow = db
    .select({ id: profiles.id, accountId: profiles.accountId, currentCaseId: profiles.currentCaseId })
    .from(profiles)
    .where(
      and(
        eq(profiles.id, profileId),
        eq(profiles.accountId, principal.accountId),
        isNull(profiles.deletedAt),
      ),
    )
    .get();
  if (!profileRow) throw new NotFoundError("Profile not found");

  const pausedAt = paused ? now : null;
  db.transaction((tx) => {
    tx.update(profiles)
      .set({ pausedAt, updatedAt: now })
      .where(eq(profiles.id, profileId))
      .run();

    writeAuditInTx(principal, tx, {
      action: paused ? "profile.pause" : "profile.unpause",
      entityType: "profile",
      entityId: profileId,
      caseId: profileRow.currentCaseId,
      outcome: "success",
    });
  });
  return { pausedAt };
}

export function listMemberNotifications(
  principal: MemberPrincipal,
  options: { db?: AppDb; limit?: number } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  return db
    .select({
      id: notifications.id,
      templateKey: notifications.templateKey,
      vars: notifications.vars,
      status: notifications.status,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
    })
    .from(notifications)
    .where(
      and(
        eq(notifications.accountId, principal.accountId),
        eq(notifications.channel, "in_app"),
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .all();
}

export function markMemberNotificationRead(
  principal: MemberPrincipal,
  notificationId: string,
  options: { now?: number; db?: AppDb } = {},
): void {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  db.update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.accountId, principal.accountId),
        isNull(notifications.readAt),
      ),
    )
    .run();
}

export function requestAccountEmailVerification(
  principal: MemberPrincipal,
  email: string,
  options: { now?: number; db?: AppDb } = {},
): { id: string; verificationToken: string; expiresAt: number } {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const env = getEnv();
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 160) {
    throw new ValidationError("Please enter a valid email address");
  }

  consumeDurableRateLimit(
    principal,
    {
      bucketKey: `email_verify:acct:${principal.accountId}`,
      windowMs: 60 * 60 * 1000,
      maxRequests: 5,
    },
    { now, db },
  );

  const id = generateId();
  const token = generateOpaqueToken();
  const expiresAt = now + 24 * 60 * 60 * 1000;

  db.transaction((tx) => {
    tx.insert(emailVerificationTokens)
      .values({
        id,
        accountId: principal.accountId,
        emailHash: hmacKeyedHash(env.HMAC_PEPPER, cleanEmail),
        emailEnc: encryptField("email_verification_tokens", "email_enc", id, cleanEmail),
        tokenHash: sha256Token(token),
        expiresAt,
        createdAt: now,
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "account.email_verification_requested",
      entityType: "account",
      entityId: principal.accountId,
      outcome: "success",
    });
  });

  return { id, verificationToken: token, expiresAt };
}

export function confirmEmailVerificationToken(
  principal: Principal,
  token: string,
  options: { now?: number; db?: AppDb } = {},
): { verified: true; accountId: string } {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const tokenRow = db
    .select()
    .from(emailVerificationTokens)
    .where(eq(emailVerificationTokens.tokenHash, sha256Token(token)))
    .get();

  if (!tokenRow || tokenRow.consumedAt || tokenRow.expiresAt < now) {
    throw new ValidationError("Verification link is invalid or expired");
  }

  const verifiedEmail = decryptField(
    "email_verification_tokens",
    "email_enc",
    tokenRow.id,
    tokenRow.emailEnc,
  );

  db.transaction((tx) => {
    tx.update(emailVerificationTokens)
      .set({ consumedAt: now })
      .where(eq(emailVerificationTokens.id, tokenRow.id))
      .run();

    tx.update(accounts)
      .set({
        emailHash: tokenRow.emailHash,
        emailEnc: encryptField("accounts", "email_enc", tokenRow.accountId, verifiedEmail),
        emailVerifiedAt: now,
        updatedAt: now,
      })
      .where(eq(accounts.id, tokenRow.accountId))
      .run();

    writeAuditInTx(principal, tx, {
      action: "account.email_verified",
      entityType: "account",
      entityId: tokenRow.accountId,
      outcome: "success",
    });
  });

  return { verified: true, accountId: tokenRow.accountId };
}

export function listMemberPrivacyRequests(
  principal: MemberPrincipal,
  options: { db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const rows = db
    .select({
      id: privacyRequests.id,
      profileId: privacyRequests.profileId,
      kind: privacyRequests.kind,
      status: privacyRequests.status,
      legalHoldReason: privacyRequests.legalHoldReason,
      requestedAt: privacyRequests.requestedAt,
      completedAt: privacyRequests.completedAt,
      exportId: dataExports.id,
      exportExpiresAt: dataExports.expiresAt,
    })
    .from(privacyRequests)
    .leftJoin(dataExports, eq(privacyRequests.id, dataExports.privacyRequestId))
    .where(eq(privacyRequests.accountId, principal.accountId))
    .orderBy(desc(privacyRequests.requestedAt))
    .all();

  return rows;
}

export function createMemberPrivacyRequest(
  principal: MemberPrincipal,
  input: {
    kind: "export" | "correction" | "delete_profile" | "delete_account";
    profileId?: string | null;
    details?: string | null;
    confirmationText?: string | null;
    now?: number;
    db?: AppDb;
    filesDir?: string;
  },
): { requestId: string; status: string; exportId?: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const env = getEnv();
  const filesDir = input.filesDir ?? env.FILES_DIR;

  if (input.kind === "delete_profile" || input.kind === "delete_account") {
    if ((input.confirmationText ?? "").trim().toUpperCase() !== "DELETE") {
      throw new ValidationError("Please type DELETE to confirm deletion request.");
    }
  }

  if (input.profileId) {
    const owned = db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.id, input.profileId), eq(profiles.accountId, principal.accountId)))
      .get();
    if (!owned) throw new NotFoundError("Profile not found");
  }

  const requestId = generateId();

  if (input.kind === "export") {
    // Build self-service DPDP JSON export encrypted under per-export DEK (FR-076)
    const acctRow = db
      .select()
      .from(accounts)
      .where(eq(accounts.id, principal.accountId))
      .get();
    const profRows = db
      .select()
      .from(profiles)
      .where(eq(profiles.accountId, principal.accountId))
      .all();
    const caseRows = db
      .select({
        id: cases.id,
        refCode: cases.refCode,
        state: cases.state,
        closedOutcome: cases.closedOutcome,
        createdAt: cases.createdAt,
      })
      .from(cases)
      .where(eq(cases.accountId, principal.accountId))
      .all();
    const consentRows = db
      .select()
      .from(consentRecords)
      .where(eq(consentRecords.recordedViaAccountId, principal.accountId))
      .all();

    const exportJson = JSON.stringify(
      {
        exportedAt: new Date(now).toISOString(),
        account: acctRow
          ? {
              id: acctRow.id,
              phoneLast4: acctRow.phoneLast4,
              preferredLanguage: acctRow.preferredLanguage,
              createdAt: acctRow.createdAt,
            }
          : null,
        profiles: profRows.map((p) => ({
          id: p.id,
          relationship: p.relationship,
          subjectName: p.subjectName,
          gender: p.gender,
          maritalStatus: p.maritalStatus,
          dobIso: decryptField("profiles", "dob_enc", p.id, p.dobEnc),
          educationSummary: p.educationSummary,
          occupationSummary: p.occupationSummary,
          createdAt: p.createdAt,
        })),
        cases: caseRows,
        consentsCount: consentRows.length,
      },
      null,
      2,
    );

    const exportId = generateId();
    const dek = crypto.randomBytes(32);
    const exportDir = path.join(filesDir, "exports");
    fs.mkdirSync(exportDir, { recursive: true });
    const fileKey = `exports/${exportId}.json.enc`;
    const fileNonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", dek, fileNonce);
    cipher.setAAD(Buffer.from(fileKey, "utf8"));
    const encData = Buffer.concat([cipher.update(exportJson, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    fs.writeFileSync(path.join(filesDir, fileKey), Buffer.concat([fileNonce, encData, tag]));

    // Wrap DEK with active FILE_WRAP_KEY or FIELD_KEYS highest key via HMAC+AES
    const wrapKey = crypto.createHash("sha256").update(env.HMAC_PEPPER, "utf8").digest();
    const wrapNonce = crypto.randomBytes(12);
    const wCipher = crypto.createCipheriv("aes-256-gcm", wrapKey, wrapNonce);
    const wEnc = Buffer.concat([wCipher.update(dek), wCipher.final()]);
    const wrappedDek = Buffer.concat([wrapNonce, wEnc, wCipher.getAuthTag()]);

    db.transaction((tx) => {
      tx.insert(privacyRequests)
        .values({
          id: requestId,
          accountId: principal.accountId,
          profileId: input.profileId ?? null,
          kind: "export",
          status: "completed",
          requestedAt: now,
          completedAt: now,
        })
        .run();

      tx.insert(dataExports)
        .values({
          id: exportId,
          privacyRequestId: requestId,
          fileKey,
          wrappedDek,
          expiresAt: now + 24 * 60 * 60 * 1000,
        })
        .run();

      writeAuditInTx(principal, tx, {
        action: "export.create",
        entityType: "privacy_request",
        entityId: requestId,
        outcome: "success",
      });
    });

    return { requestId, status: "completed", exportId };
  }

  db.transaction((tx) => {
    tx.insert(privacyRequests)
      .values({
        id: requestId,
        accountId: principal.accountId,
        profileId: input.profileId ?? null,
        kind: input.kind,
        detailsEnc: input.details?.trim()
          ? encryptField("privacy_requests", "details_enc", requestId, input.details.trim())
          : null,
        status: "requested",
        requestedAt: now,
      })
      .run();

    tx.insert(staffAlerts)
      .values({
        id: generateId(),
        kind: "desk_lead_review",
        targetRole: "admin",
        createdAt: now,
      })
      .run();

    if (input.kind === "delete_account") {
      tx.insert(riskFlags)
        .values({
          id: generateId(),
          accountId: principal.accountId,
          kind: "detail_mismatch",
          detail: `Account deletion requested (${requestId})`,
          status: "open",
          createdAt: now,
        })
        .run();
    }

    writeAuditInTx(principal, tx, {
      action: `privacy.${input.kind}_requested`,
      entityType: "privacy_request",
      entityId: requestId,
      outcome: "success",
    });
  });

  return { requestId, status: "requested" };
}

export function downloadMemberDataExport(
  principal: MemberPrincipal,
  exportId: string,
  options: { now?: number; db?: AppDb; filesDir?: string } = {},
): { filename: string; content: string } {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const env = getEnv();
  const filesDir = options.filesDir ?? env.FILES_DIR;

  const row = db
    .select({
      exportId: dataExports.id,
      fileKey: dataExports.fileKey,
      wrappedDek: dataExports.wrappedDek,
      expiresAt: dataExports.expiresAt,
      accountId: privacyRequests.accountId,
    })
    .from(dataExports)
    .innerJoin(privacyRequests, eq(dataExports.privacyRequestId, privacyRequests.id))
    .where(eq(dataExports.id, exportId))
    .get();

  if (!row || row.accountId !== principal.accountId) {
    throw new NotFoundError("Export not found");
  }
  if (row.expiresAt < now) {
    throw new ConflictError("Data export link has expired; request a new export");
  }

  const wrapKey = crypto.createHash("sha256").update(env.HMAC_PEPPER, "utf8").digest();
  const wNonce = row.wrappedDek.subarray(0, 12);
  const wTag = row.wrappedDek.subarray(row.wrappedDek.length - 16);
  const wData = row.wrappedDek.subarray(12, row.wrappedDek.length - 16);
  const wDecipher = crypto.createDecipheriv("aes-256-gcm", wrapKey, wNonce);
  wDecipher.setAuthTag(wTag);
  const dek = Buffer.concat([wDecipher.update(wData), wDecipher.final()]);

  const blob = fs.readFileSync(
    /*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ filesDir, row.fileKey),
  );
  const fNonce = blob.subarray(0, 12);
  const fTag = blob.subarray(blob.length - 16);
  const fData = blob.subarray(12, blob.length - 16);
  const fDecipher = crypto.createDecipheriv("aes-256-gcm", dek, fNonce);
  fDecipher.setAAD(Buffer.from(row.fileKey, "utf8"));
  fDecipher.setAuthTag(fTag);
  const jsonText = Buffer.concat([fDecipher.update(fData), fDecipher.final()]).toString("utf8");

  db.update(dataExports)
    .set({ downloadedAt: now })
    .where(eq(dataExports.id, exportId))
    .run();

  return {
    filename: `lifepartner24-export-${exportId}.json`,
    content: jsonText,
  };
}
