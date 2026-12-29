import { verify as argon2Verify } from "@node-rs/argon2";
import type { Db, GridFSBucket } from "mongodb";
import { getEnv } from "@/config/env";
import { asBuffer, getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import {
  decryptField,
  encryptField,
  generateId,
  generateOpaqueToken,
  hmacKeyedHash,
  sha256Token,
} from "@/services/crypto";
import {
  deleteStoredFile,
  encryptAndStoreFile,
  readAndDecryptFile,
  signFileAccessUrl,
} from "@/services/uploadPipeline";
import { writeAuditInTx } from "./audit";
import { transitionCaseState } from "./cases";
import { getLatestConsentStatus, recordConsent, type ConsentType } from "./consents";
import { enqueueNotificationInTx } from "./notifications";
import { consumeDurableRateLimit } from "./rateLimit";
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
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
  "Submitted",
  "DeskCallPending",
  "Called",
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

const VERIFIED_LOCK_STATES = new Set([
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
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
    hasLikedMatch?: boolean;
    hasMutualMatch?: boolean;
    updatedAt: number;
  }>;
  unreadNotificationsCount: number;
  needsPhone?: boolean;
}

export async function countUnreadMemberNotifications(
  principal: MemberPrincipal,
  options: { db?: Db } = {},
): Promise<number> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  return cols.notifications.countDocuments({
    accountId: principal.accountId,
    channel: "in_app",
    readAt: null,
  });
}

export async function getMemberPortalFlags(
  principal: MemberPrincipal,
  options: { db?: Db } = {},
): Promise<{ unreadNotificationsCount: number; hasStage1Profile: boolean }> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const [unreadNotificationsCount, verifiedCaseCount] = await Promise.all([
    cols.notifications.countDocuments({
      accountId: principal.accountId,
      channel: "in_app",
      readAt: null,
    }),
    cols.cases.countDocuments({
      accountId: principal.accountId,
      state: {
        $in: [
          "Active",
          "MatchSuggested",
          "MemberInterested",
          "CounterpartyFlagged",
          "BothConsented",
          "MeetingScheduled",
        ],
      },
    }),
  ]);
  return {
    unreadNotificationsCount,
    hasStage1Profile: verifiedCaseCount > 0,
  };
}

export async function getMemberDashboard(
  principal: MemberPrincipal,
  options: { db?: Db } = {},
): Promise<MemberDashboardSummary> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);

  const [profileDocs, accountDoc, unreadCount, accountCases, openCallbacks] = await Promise.all([
    cols.profiles.findAll(
      { accountId: principal.accountId, deletedAt: null },
      { sort: { updatedAt: -1 } },
    ),
    cols.accounts.findOne(
      { id: principal.accountId },
      { projection: { phoneLast4: 1 } },
    ),
    cols.notifications.countDocuments({
      accountId: principal.accountId,
      channel: "in_app",
      readAt: null,
    }),
    cols.cases.findAll(
      { accountId: principal.accountId },
      { projection: { id: 1 } },
    ),
    cols.callbackRequests.findAll(
      { accountId: principal.accountId, handledAt: null },
      { projection: { caseId: 1 } },
    ),
  ]);

  const profileIds = profileDocs.map((p) => p.id);
  const caseIds = profileDocs
    .map((p) => p.currentCaseId)
    .filter((id): id is string => Boolean(id));
  const allAcctCaseIds = accountCases.map((c) => c.id);

  const [caseDocs, biodataDocs, prefDocs, photoDocs, sentSugs, memberMatchSugs] =
    await Promise.all([
      caseIds.length > 0 ? cols.cases.findAll({ id: { $in: caseIds } }) : Promise.resolve([]),
      profileIds.length > 0
        ? cols.profileBiodata.findAll(
            { profileId: { $in: profileIds } },
            { projection: { profileId: 1 } },
          )
        : Promise.resolve([]),
      profileIds.length > 0
        ? cols.partnerPreferences.findAll(
            { profileId: { $in: profileIds } },
            { projection: { profileId: 1 } },
          )
        : Promise.resolve([]),
      profileIds.length > 0
        ? cols.photos.findAll(
            { profileId: { $in: profileIds }, deletedAt: null },
            { projection: { profileId: 1 } },
          )
        : Promise.resolve([]),
      allAcctCaseIds.length > 0
        ? cols.suggestions.findAll(
            { caseId: { $in: allAcctCaseIds }, status: "sent" },
            { projection: { caseId: 1 } },
          )
        : Promise.resolve([]),
      profileIds.length > 0
        ? cols.suggestions.findAll(
            {
              $or: [
                {
                  profileId: { $in: profileIds },
                  status: { $in: ["requested", "notified", "pending", "mutual_acceptance"] },
                },
                {
                  candidateProfileId: { $in: profileIds },
                  status: "mutual_acceptance",
                },
              ],
            },
            { projection: { profileId: 1, candidateProfileId: 1, status: 1 } },
          )
        : Promise.resolve([]),
    ]);

  const caseById = new Map(caseDocs.map((c) => [c.id, c]));
  const biodataSet = new Set(biodataDocs.map((b) => b.profileId));
  const prefSet = new Set(prefDocs.map((p) => p.profileId));
  const photoCountMap = new Map<string, number>();
  for (const ph of photoDocs) {
    photoCountMap.set(ph.profileId, (photoCountMap.get(ph.profileId) ?? 0) + 1);
  }

  const suggMap = new Map<string, number>();
  for (const s of sentSugs) {
    suggMap.set(s.caseId, (suggMap.get(s.caseId) ?? 0) + 1);
  }
  const likedProfileSet = new Set<string>();
  const mutualProfileSet = new Set<string>();
  for (const ms of memberMatchSugs) {
    likedProfileSet.add(ms.profileId);
    if (ms.status === "mutual_acceptance") {
      likedProfileSet.add(ms.candidateProfileId);
      mutualProfileSet.add(ms.profileId);
      mutualProfileSet.add(ms.candidateProfileId);
    }
  }
  const cbSet = new Set(openCallbacks.map((c) => c.caseId));

  return {
    profiles: profileDocs.map((row) => {
      const c = row.currentCaseId ? caseById.get(row.currentCaseId) ?? null : null;
      let score = 25;
      if (row.educationSummary && row.occupationSummary) score += 15;
      if (row.heightCm) score += 10;
      if (biodataSet.has(row.id)) score += 20;
      if (prefSet.has(row.id)) score += 15;
      if ((photoCountMap.get(row.id) ?? 0) >= 1) score += 15;
      return {
        profileId: row.id,
        subjectName: row.subjectName,
        relationship: row.relationship,
        gender: row.gender,
        maritalStatus: row.maritalStatus,
        pausedAt: row.pausedAt,
        showcasePublic: Boolean(row.showcasePublic),
        completionPercent: Math.min(100, score),
        caseId: c?.id ?? null,
        refCode: c?.refCode ?? null,
        caseState: c?.state ?? null,
        closedOutcome: c?.closedOutcome ?? null,
        caseVersion: c?.version ?? null,
        openSuggestionsCount: c ? (suggMap.get(c.id) ?? 0) : 0,
        hasOpenCallback: c ? cbSet.has(c.id) : false,
        hasLikedMatch: likedProfileSet.has(row.id),
        hasMutualMatch: mutualProfileSet.has(row.id),
        updatedAt: row.updatedAt,
      };
    }),
    unreadNotificationsCount: unreadCount,
    needsPhone: accountDoc?.phoneLast4 === "----",
  };
}

export async function getMemberSuggestionsContext(
  principal: MemberPrincipal,
  requestedCaseId: string | null,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);

  const [profileDocs, caseDocs, unreadNotificationsCount] = await Promise.all([
    cols.profiles.findAll(
      { accountId: principal.accountId, deletedAt: null },
      { sort: { updatedAt: -1 } },
    ),
    cols.cases.findAll({ accountId: principal.accountId }),
    cols.notifications.countDocuments({
      accountId: principal.accountId,
      channel: "in_app",
      readAt: null,
    }),
  ]);

  const caseById = new Map(caseDocs.map((c) => [c.id, c]));
  const profileById = new Map(profileDocs.map((p) => [p.id, p]));

  const dashboard: MemberDashboardSummary = {
    profiles: profileDocs.map((row) => {
      const c = row.currentCaseId ? (caseById.get(row.currentCaseId) ?? null) : null;
      return {
        profileId: row.id,
        subjectName: row.subjectName,
        relationship: row.relationship,
        gender: row.gender,
        maritalStatus: row.maritalStatus,
        pausedAt: row.pausedAt,
        showcasePublic: Boolean(row.showcasePublic),
        completionPercent: 100,
        caseId: c?.id ?? null,
        refCode: c?.refCode ?? null,
        caseState: c?.state ?? null,
        closedOutcome: c?.closedOutcome ?? null,
        caseVersion: c?.version ?? null,
        openSuggestionsCount: 0,
        hasOpenCallback: false,
        updatedAt: row.updatedAt,
      };
    }),
    unreadNotificationsCount,
  };

  const casesWithIds = dashboard.profiles.filter((p) => p.caseId);
  const activeCaseId =
    (requestedCaseId && casesWithIds.find((c) => c.caseId === requestedCaseId)?.caseId) ||
    casesWithIds[0]?.caseId ||
    null;
  const activeCaseRow = activeCaseId ? (caseById.get(activeCaseId) ?? undefined) : undefined;
  const activeProfileRow = activeCaseRow
    ? (profileById.get(activeCaseRow.profileId) ?? undefined)
    : undefined;

  return {
    dashboard,
    activeCaseId,
    activeCaseRow,
    activeProfileRow,
  };
}

export async function saveIntakeDraft(
  principal: MemberPrincipal,
  input: {
    draftId?: string | null;
    profileId?: string | null;
    step: number;
    data: Record<string, unknown>;
    now?: number;
    db?: Db;
  },
): Promise<{ draftId: string; updatedAt: number }> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  const expiresAt = now + 90 * 24 * 60 * 60 * 1000;
  const draftId = input.draftId?.trim() || generateId();

  const existing = await cols.intakeDrafts.findOne(
    { id: draftId },
    { projection: { id: 1, accountId: 1 } },
  );

  if (existing && existing.accountId !== principal.accountId) {
    throw new NotFoundError("Draft not found");
  }

  const serialized = JSON.stringify(input.data);
  const enc = encryptField("intake_drafts", "data_enc", draftId, serialized);

  if (existing) {
    await cols.intakeDrafts.updateOne(
      { id: draftId },
      {
        $set: {
          step: input.step,
          dataEnc: enc,
          updatedAt: now,
          expiresAt,
        },
      },
    );
  } else {
    await cols.intakeDrafts.insertOne({
      _id: draftId,
      id: draftId,
      accountId: principal.accountId,
      profileId: input.profileId ?? null,
      step: input.step,
      dataEnc: enc,
      updatedAt: now,
      expiresAt,
    });
  }

  return { draftId, updatedAt: now };
}

export async function getLatestIntakeDraft(
  principal: MemberPrincipal,
  options: { db?: Db } = {},
): Promise<{ draftId: string; step: number; data: Record<string, unknown>; updatedAt: number } | null> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const row = await cols.intakeDrafts
    .find({ accountId: principal.accountId }, { sort: { updatedAt: -1 }, limit: 1 })
    .next();

  if (!row) return null;
  const raw = decryptField("intake_drafts", "data_enc", row.id, asBuffer(row.dataEnc));
  return {
    draftId: row.id,
    step: row.step,
    data: JSON.parse(raw) as Record<string, unknown>,
    updatedAt: row.updatedAt,
  };
}

export async function deleteIntakeDraft(
  principal: MemberPrincipal,
  draftId: string,
  options: { db?: Db } = {},
): Promise<void> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  await cols.intakeDrafts.deleteOne({ id: draftId, accountId: principal.accountId });
}

export async function getMemberProfileDetail(
  principal: MemberPrincipal,
  profileId: string,
  options: { db?: Db; now?: number } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  const profileRow = await cols.profiles.findOne({
    id: profileId,
    accountId: principal.accountId,
    deletedAt: null,
  });

  if (!profileRow) {
    throw new NotFoundError("Profile not found");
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
  const caseId = profileRow.currentCaseId;

  const [caseRow, transitions, biodataRow, prefRow, visRows, photoRows, docRows, consentResults] =
    await Promise.all([
      caseId ? cols.cases.findOne({ id: caseId }) : Promise.resolve(null),
      caseId
        ? cols.caseTransitions.findAll(
            { caseId },
            {
              sort: { createdAt: -1 },
              projection: {
                _id: 0,
                id: 1,
                fromState: 1,
                toState: 1,
                transitionId: 1,
                createdAt: 1,
              },
            },
          )
        : Promise.resolve([]),
      cols.profileBiodata.findOne({ profileId }),
      cols.partnerPreferences.findOne({ profileId }),
      cols.profileVisibility.findAll({ profileId }),
      cols.photos.findAll(
        { profileId, deletedAt: null },
        {
          projection: {
            _id: 0,
            id: 1,
            mime: 1,
            width: 1,
            height: 1,
            isPrimary: 1,
            moderationStatus: 1,
            rejectionReason: 1,
            createdAt: 1,
          },
        },
      ),
      cols.documents.findAll(
        { profileId, deletedAt: null },
        {
          projection: {
            _id: 0,
            id: 1,
            kind: 1,
            pageCount: 1,
            avStatus: 1,
            moderationStatus: 1,
            rejectionReason: 1,
            createdAt: 1,
          },
        },
      ),
      Promise.all(
        consentTypes.map(async (ct) => ({
          ct,
          status: (await getLatestConsentStatus(principal, profileId, ct, "", { db }))?.status,
        })),
      ),
    ]);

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

  const consents: Record<string, boolean> = {};
  for (const item of consentResults) {
    consents[item.ct] = item.status === "granted";
  }

  const dobIso = decryptField("profiles", "dob_enc", profileRow.id, asBuffer(profileRow.dobEnc));

  const decryptOpt = (col: string, buf: Buffer | null | undefined) =>
    buf ? decryptField("profile_biodata", col, profileRow.id, asBuffer(buf)) : null;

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
          yearOfPassing: (biodataRow as { yearOfPassing?: string | null }).yearOfPassing ?? null,
          currentCity: (biodataRow as { currentCity?: string | null }).currentCity ?? null,
          workCity: (biodataRow as { workCity?: string | null }).workCity ?? null,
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
  subjectName?: string | null;
  gender?: "male" | "female" | null;
  dobIso?: string | null;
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
  yearOfPassing?: string | null;
  currentCity?: string | null;
  workCity?: string | null;
  additionalQualifications?: string | null;
  designation?: string | null;
  employer?: string | null;
  employmentType?: string | null;
  workCityId?: string | null;
  annualIncome?: string | null;
  family?: {
    fatherName?: string;
    fatherOccupation?: string;
    motherName?: string;
    motherOccupation?: string;
    siblings?: string;
    nativePlace?: string;
    familyValues?: string;
    personality?: string;
    lifestyle?: string;
    contactPerson?: string;
    contactEmail?: string;
  } | null;
  familyContactPhone?: string | null;
  alternatePhone?: string | null;
  address?: string | null;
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
  visibility?: Partial<Record<VisibilityGroup, VisibilityLevel>>;
  grantCategoryConsents?: Array<
    "cat_religion" | "cat_caste" | "cat_horoscope" | "cat_photos" | "cat_income" | "cat_family"
  >;
  showcasePublic?: boolean;
  noticeVersion?: string;
  submitForReview?: boolean;
  expectedCaseVersion?: number;
  now?: number;
  db?: Db;
}

export async function saveStage2Biodata(
  principal: MemberPrincipal,
  profileId: string,
  input: Stage2BiodataInput,
): Promise<{ saved: true; stagedForReview: boolean; submittedToStage2Received: boolean }> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const profileRow = await cols.profiles.findOne({
    id: profileId,
    accountId: principal.accountId,
    deletedAt: null,
  });
  if (!profileRow) throw new NotFoundError("Profile not found");

  const caseRow = profileRow.currentCaseId
    ? await cols.cases.findOne({ id: profileRow.currentCaseId })
    : null;
  if (!caseRow || !STAGE2_EDITABLE_STATES.has(caseRow.state)) {
    throw new ConflictError(
      "Stage 2 biodata can only be edited once registration desk opens Stage 2",
    );
  }

  if (POST_CONSENT_IDENTITY_LOCK_STATES.has(caseRow.state)) {
    const existingDob = decryptField(
      "profiles",
      "dob_enc",
      profileRow.id,
      asBuffer(profileRow.dobEnc),
    );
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

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    if (input.grantCategoryConsents?.length) {
      const givenBy = profileRow.relationship === "self" ? "subject" : "submitter";
      for (const ct of input.grantCategoryConsents) {
        await recordConsent(principal, {
          profileId,
          caseId: caseRow.id,
          consentType: ct,
          status: "granted",
          givenBy,
          method: "in_app",
          noticeVersion: noticeVer,
          purposeCode: "stage2_biodata",
          now,
          db: txDb,
        });
      }
    }

    const hasConsent = async (ct: ConsentType) =>
      (await getLatestConsentStatus(principal, profileId, ct, "", { db: txDb }))?.status ===
      "granted";

    const hasHoroscopeData = Boolean(
      input.birthTimePlace?.trim() ||
        input.gotra?.trim() ||
        input.nakshatra?.trim() ||
        input.rashi?.trim() ||
        input.dosham?.trim(),
    );
    if (hasHoroscopeData && !(await hasConsent("cat_horoscope"))) {
      throw new ValidationError(
        "Horoscope details require explicit category consent (cat_horoscope) first.",
      );
    }
    if (input.annualIncome?.trim() && !(await hasConsent("cat_income"))) {
      throw new ValidationError(
        "Income details require explicit category consent (cat_income) first.",
      );
    }
    const hasFamilyData = Boolean(
      input.family &&
        Object.values(input.family).some((v) => typeof v === "string" && v.trim().length > 0),
    );
    if ((hasFamilyData || input.familyContactPhone?.trim()) && !(await hasConsent("cat_family"))) {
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

    if (effectiveReligionId && !(await hasConsent("cat_religion"))) {
      throw new ValidationError(
        "Religion data processing requires explicit category consent (cat_religion).",
      );
    }
    if ((effectiveCasteId || effectiveDenominationId) && !(await hasConsent("cat_caste"))) {
      throw new ValidationError(
        "Community/caste/denomination processing requires explicit category consent (cat_caste).",
      );
    }

    if (
      input.preferences.ageMin < 18 ||
      input.preferences.ageMax > 85 ||
      input.preferences.ageMin > input.preferences.ageMax
    ) {
      throw new ValidationError("Partner age range must be between 18 and 85 (min <= max).");
    }

    const existingBio = await txCols.profileBiodata.findOne({ profileId });

    const decryptExistingOpt = (col: string, buf: Buffer | null | undefined): string | null =>
      buf ? decryptField("profile_biodata", col, profileId, asBuffer(buf)) : null;

    let existingFamily: Record<string, string> = {};
    const existingFamilyStr = decryptExistingOpt("family_enc", existingBio?.familyEnc);
    if (existingFamilyStr) {
      try {
        existingFamily = JSON.parse(existingFamilyStr) as Record<string, string>;
      } catch {
        existingFamily = {};
      }
    }

    const keepStr = (_existing: string | null | undefined, incoming: string | null | undefined) =>
      incoming?.trim() || null;
    const keepNum = (existing: number | null | undefined, incoming: number | null | undefined) =>
      incoming ?? existing ?? null;

    const existingBioExt = existingBio as
      | (typeof existingBio & {
          yearOfPassing?: string | null;
          currentCity?: string | null;
          workCity?: string | null;
        })
      | null;

    const mergedFamily: Record<string, string> = {};
    const incomingFam = (input.family ?? {}) as Record<string, string | undefined>;
    const allFamKeys = new Set([
      ...Object.keys(existingFamily),
      ...Object.keys(incomingFam),
    ]);
    for (const k of allFamKeys) {
      const kept = keepStr(existingFamily[k], incomingFam[k]);
      if (kept) mergedFamily[k] = kept;
    }
    const hasMergedFamily = Object.keys(mergedFamily).length > 0;

    await txCols.profiles.updateOne(
      { id: profileId },
      {
        $set: {
          heightCm: keepNum(profileRow.heightCm, input.heightCm),
          diet: keepStr(profileRow.diet, input.diet),
          smoking: keepStr(profileRow.smoking, input.smoke),
          drinking: keepStr(profileRow.drinking, input.drink),
          motherTongueId: keepStr(profileRow.motherTongueId, input.motherTongueId),
          religionId: effectiveReligionId,
          casteId: keepStr(profileRow.casteId, effectiveCasteId),
          denominationId: keepStr(profileRow.denominationId, effectiveDenominationId),
          communityOther: keepStr(profileRow.communityOther, effectiveCommunityOther),
          educationSummary: keepStr(profileRow.educationSummary, input.educationSummary),
          occupationSummary: keepStr(profileRow.occupationSummary, input.occupationSummary),
          updatedAt: now,
        },
      },
    );

    const encOpt = (col: string, val: string | null | undefined) =>
      val && val.trim().length > 0
        ? encryptField("profile_biodata", col, profileId, val.trim())
        : null;

    await txCols.profileBiodata.updateOne(
      { profileId },
      {
        $set: {
          _id: profileId,
          profileId,
          fullName: keepStr(existingBio?.fullName, input.fullName),
          weightKg: keepNum(existingBio?.weightKg, input.weightKg),
          complexion: keepStr(existingBio?.complexion, input.complexion),
          bodyType: keepStr(existingBio?.bodyType, input.bodyType),
          disabilityNoteEnc: encOpt(
            "disability_note_enc",
            keepStr(decryptExistingOpt("disability_note_enc", existingBio?.disabilityNoteEnc), input.disabilityNote),
          ),
          languagesKnown: input.languagesKnown ? JSON.stringify(input.languagesKnown) : null,
          childrenCount: keepNum(existingBio?.childrenCount, input.childrenCount),
          hobbies: keepStr(existingBio?.hobbies, input.hobbies),
          birthTimePlaceEnc: encOpt(
            "birth_time_place_enc",
            keepStr(decryptExistingOpt("birth_time_place_enc", existingBio?.birthTimePlaceEnc), input.birthTimePlace),
          ),
          gotraEnc: encOpt(
            "gotra_enc",
            keepStr(decryptExistingOpt("gotra_enc", existingBio?.gotraEnc), input.gotra),
          ),
          nakshatraEnc: encOpt(
            "nakshatra_enc",
            keepStr(decryptExistingOpt("nakshatra_enc", existingBio?.nakshatraEnc), input.nakshatra),
          ),
          rashiEnc: encOpt(
            "rashi_enc",
            keepStr(decryptExistingOpt("rashi_enc", existingBio?.rashiEnc), input.rashi),
          ),
          doshamEnc: encOpt(
            "dosham_enc",
            keepStr(decryptExistingOpt("dosham_enc", existingBio?.doshamEnc), input.dosham),
          ),
          churchDiocese: keepStr(existingBio?.churchDiocese, input.churchDiocese),
          highestQualificationId: keepStr(existingBio?.highestQualificationId, input.highestQualificationId),
          institution: keepStr(existingBio?.institution, input.institution),
          yearOfPassing: keepStr(existingBioExt?.yearOfPassing, input.yearOfPassing),
          currentCity: keepStr(existingBioExt?.currentCity, input.currentCity),
          workCity: keepStr(existingBioExt?.workCity, input.workCity),
          additionalQualifications: keepStr(
            existingBio?.additionalQualifications,
            input.additionalQualifications,
          ),
          designation: keepStr(existingBio?.designation, input.designation),
          employer: keepStr(existingBio?.employer, input.employer),
          employmentType: keepStr(existingBio?.employmentType, input.employmentType),
          workCityId: keepStr(existingBio?.workCityId, input.workCityId),
          annualIncomeEnc: encOpt(
            "annual_income_enc",
            keepStr(decryptExistingOpt("annual_income_enc", existingBio?.annualIncomeEnc), input.annualIncome),
          ),
          familyEnc: hasMergedFamily
            ? encryptField("profile_biodata", "family_enc", profileId, JSON.stringify(mergedFamily))
            : null,
          familyContactPhoneEnc: encOpt(
            "family_contact_phone_enc",
            keepStr(
              decryptExistingOpt("family_contact_phone_enc", existingBio?.familyContactPhoneEnc),
              input.familyContactPhone,
            ),
          ),
          alternatePhoneEnc: encOpt(
            "alternate_phone_enc",
            keepStr(
              decryptExistingOpt("alternate_phone_enc", existingBio?.alternatePhoneEnc),
              input.alternatePhone,
            ),
          ),
          addressEnc: encOpt(
            "address_enc",
            keepStr(decryptExistingOpt("address_enc", existingBio?.addressEnc), input.address),
          ),
          submittedAt: input.submitForReview ? now : (existingBio?.submittedAt ?? null),
          reviewedAt: existingBio?.reviewedAt ?? null,
          reviewedBy: existingBio?.reviewedBy ?? null,
          pendingChangesEnc: existingBio?.pendingChangesEnc ?? null,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await txCols.partnerPreferences.updateOne(
      { profileId },
      {
        $set: {
          _id: profileId,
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
        },
      },
      { upsert: true },
    );

    for (const grp of DEFAULT_VISIBILITY_GROUPS) {
      const level = input.visibility?.[grp] ?? "staff_only";
      await txCols.profileVisibility.updateOne(
        { profileId, fieldGroup: grp },
        {
          $set: {
            _id: `${profileId}:${grp}`,
            profileId,
            fieldGroup: grp,
            level,
            updatedAt: now,
          },
        },
        { upsert: true },
      );
    }

    if (typeof input.showcasePublic === "boolean") {
      const nextFlag = input.showcasePublic ? 1 : 0;
      if (nextFlag !== profileRow.showcasePublic) {
        await txCols.profiles.updateOne(
          { id: profileId },
          { $set: { showcasePublic: nextFlag, updatedAt: now } },
        );
        await recordConsent(principal, {
          profileId,
          caseId: caseRow.id,
          consentType: "public_showcase",
          status: input.showcasePublic ? "granted" : "withdrawn",
          givenBy: profileRow.relationship === "self" ? "subject" : "submitter",
          method: "in_app",
          noticeVersion: noticeVer,
          purposeCode: "featured_public_showcase",
          now,
          db: txDb,
        });
      }
    }

    await writeAuditInTx(principal, txDb, {
      action: stagedForReview ? "profile.stage2_pending_edit" : "profile.stage2_save",
      entityType: "profile",
      entityId: profileId,
      caseId: caseRow.id,
      outcome: "success",
    });

    if (input.submitForReview && caseRow.state === "Stage2Open") {
      await transitionCaseState(principal, {
        caseId: caseRow.id,
        toState: "Stage2Received",
        transitionId: "T17",
        expectedVersion: input.expectedCaseVersion ?? caseRow.version,
        notes: "Member submitted Stage 2 biodata",
        now,
        db: txDb,
      });
      submittedToStage2Received = true;
    }
  }, db);

  return { saved: true, stagedForReview, submittedToStage2Received };
}

export async function requestCaseCallback(
  principal: MemberPrincipal,
  caseId: string,
  input: { windowStart: number; windowEnd: number; now?: number; db?: Db },
): Promise<{ id: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  const caseRow = await cols.cases.findOne(
    { id: caseId, accountId: principal.accountId },
    { projection: { id: 1, accountId: 1, state: 1 } },
  );
  if (!caseRow || caseRow.state === "Closed") {
    throw new NotFoundError("Open case not found");
  }
  if (input.windowEnd <= input.windowStart) {
    throw new ValidationError("Callback window end must be after start");
  }

  const existingOpen = await cols.callbackRequests.findOne(
    { caseId, handledAt: null },
    { projection: { id: 1 } },
  );
  if (existingOpen) {
    throw new ConflictError("A callback request is already open for this case");
  }

  const id = generateId();
  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.callbackRequests.insertOne({
      _id: id,
      id,
      caseId,
      accountId: principal.accountId,
      windowStart: input.windowStart,
      windowEnd: input.windowEnd,
      createdAt: now,
      handledAt: null,
      handledBy: null,
    });

    await txCols.cases.updateOne(
      { id: caseId },
      { $set: { nextCallbackAt: input.windowStart, updatedAt: now } },
    );

    await writeAuditInTx(principal, txDb, {
      action: "case.callback_request",
      entityType: "case",
      entityId: caseId,
      caseId,
      outcome: "success",
    });
  }, db);

  return { id };
}

export async function toggleProfilePause(
  principal: MemberPrincipal,
  profileId: string,
  paused: boolean,
  options: { now?: number; db?: Db } = {},
): Promise<{ pausedAt: number | null }> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  const profileRow = await cols.profiles.findOne(
    { id: profileId, accountId: principal.accountId, deletedAt: null },
    { projection: { id: 1, accountId: 1, currentCaseId: 1 } },
  );
  if (!profileRow) throw new NotFoundError("Profile not found");

  const pausedAt = paused ? now : null;
  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.profiles.updateOne(
      { id: profileId },
      { $set: { pausedAt, updatedAt: now } },
    );

    await writeAuditInTx(principal, txDb, {
      action: paused ? "profile.pause" : "profile.unpause",
      entityType: "profile",
      entityId: profileId,
      caseId: profileRow.currentCaseId,
      outcome: "success",
    });
  }, db);
  return { pausedAt };
}

export async function listMemberNotifications(
  principal: MemberPrincipal,
  options: { db?: Db; limit?: number } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  return cols.notifications.findAll(
    { accountId: principal.accountId, channel: "in_app" },
    {
      sort: { createdAt: -1 },
      limit,
      projection: {
        _id: 0,
        id: 1,
        templateKey: 1,
        vars: 1,
        status: 1,
        createdAt: 1,
        readAt: 1,
      },
    },
  );
}

export async function requestBiodataEditUnlock(
  principal: MemberPrincipal,
  profileId: string,
  reason?: string | null,
  options: { db?: Db; now?: number } = {},
): Promise<{ requested: true }> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  const profileRow = await cols.profiles.findOne({
    id: profileId,
    accountId: principal.accountId,
    deletedAt: null,
  });
  if (!profileRow) throw new NotFoundError("Profile not found");

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const alertId = generateId();
    await txCols.staffAlerts.insertOne({
      _id: alertId,
      id: alertId,
      kind: "biodata_edit_request",
      targetRole: "admin",
      caseId: profileRow.currentCaseId ?? null,
      staffUserId: null,
      createdAt: now,
      acknowledgedBy: null,
      acknowledgedAt: null,
    });

    await writeAuditInTx(principal, txDb, {
      action: "member.biodata_unlock_requested",
      entityType: "profile",
      entityId: profileId,
      caseId: profileRow.currentCaseId,
      outcome: "success",
      metadata: { reason: reason?.trim().slice(0, 200) || "Member requested edit access" },
    });

    return { requested: true };
  }, db);
}

export async function markAllMemberNotificationsRead(
  principal: MemberPrincipal,
  options: { db?: Db; now?: number } = {},
): Promise<void> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  await cols.notifications.updateMany(
    { accountId: principal.accountId, channel: "in_app", readAt: null },
    { $set: { readAt: now } },
  );
}

export async function markMemberNotificationRead(
  principal: MemberPrincipal,
  notificationId: string,
  options: { now?: number; db?: Db } = {},
): Promise<void> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  await cols.notifications.updateOne(
    { id: notificationId, accountId: principal.accountId, readAt: null },
    { $set: { readAt: now } },
  );
}

export async function requestAccountEmailVerification(
  principal: MemberPrincipal,
  email: string,
  options: { now?: number; db?: Db } = {},
): Promise<{ id: string; verificationToken: string; expiresAt: number }> {
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();
  const env = getEnv();
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 160) {
    throw new ValidationError("Please enter a valid email address");
  }

  await consumeDurableRateLimit(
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

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.emailVerificationTokens.insertOne({
      _id: id,
      id,
      accountId: principal.accountId,
      emailHash: hmacKeyedHash(env.HMAC_PEPPER, cleanEmail),
      emailEnc: encryptField("email_verification_tokens", "email_enc", id, cleanEmail),
      tokenHash: sha256Token(token),
      expiresAt,
      consumedAt: null,
      createdAt: now,
    });

    await writeAuditInTx(principal, txDb, {
      action: "account.email_verification_requested",
      entityType: "account",
      entityId: principal.accountId,
      outcome: "success",
    });
  }, db);

  return { id, verificationToken: token, expiresAt };
}

export async function confirmEmailVerificationToken(
  principal: Principal,
  token: string,
  options: { now?: number; db?: Db } = {},
): Promise<{ verified: true; accountId: string }> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  const tokenRow = await cols.emailVerificationTokens.findOne({
    tokenHash: sha256Token(token),
  });

  if (!tokenRow || tokenRow.consumedAt || tokenRow.expiresAt < now) {
    throw new ValidationError("Verification link is invalid or expired");
  }

  const verifiedEmail = decryptField(
    "email_verification_tokens",
    "email_enc",
    tokenRow.id,
    asBuffer(tokenRow.emailEnc),
  );

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.emailVerificationTokens.updateOne(
      { id: tokenRow.id },
      { $set: { consumedAt: now } },
    );

    await txCols.accounts.updateOne(
      { id: tokenRow.accountId },
      {
        $set: {
          emailHash: asBuffer(tokenRow.emailHash),
          emailEnc: encryptField("accounts", "email_enc", tokenRow.accountId, verifiedEmail),
          emailVerifiedAt: now,
          updatedAt: now,
        },
      },
    );

    await writeAuditInTx(principal, txDb, {
      action: "account.email_verified",
      entityType: "account",
      entityId: tokenRow.accountId,
      outcome: "success",
    });
  }, db);

  return { verified: true, accountId: tokenRow.accountId };
}

export async function listMemberPrivacyRequests(
  principal: MemberPrincipal,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const reqs = await cols.privacyRequests.findAll(
    { accountId: principal.accountId },
    { sort: { requestedAt: -1 } },
  );
  if (reqs.length === 0) return [];
  const reqIds = reqs.map((r) => r.id);
  const exportsList = await cols.dataExports.findAll({ privacyRequestId: { $in: reqIds } });
  const exportByReq = new Map(exportsList.map((e) => [e.privacyRequestId, e]));

  return reqs.map((r) => {
    const exp = exportByReq.get(r.id);
    return {
      id: r.id,
      profileId: r.profileId,
      kind: r.kind,
      status: r.status,
      legalHoldReason: r.legalHoldReason,
      requestedAt: r.requestedAt,
      completedAt: r.completedAt,
      exportId: exp?.id ?? null,
      exportExpiresAt: exp?.expiresAt ?? null,
    };
  });
}

export async function createMemberPrivacyRequest(
  principal: MemberPrincipal,
  input: {
    kind: "export" | "correction" | "delete_profile" | "delete_account";
    profileId?: string | null;
    details?: string | null;
    confirmationText?: string | null;
    now?: number;
    db?: Db;
    filesDir?: string;
    gridFs?: GridFSBucket;
  },
): Promise<{ requestId: string; status: string; exportId?: string }> {
  const conn = input.db && (input.filesDir || input.gridFs) ? null : await getDbConnection();
  const db = input.db ?? conn!.db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  if (input.kind === "delete_profile" || input.kind === "delete_account") {
    if ((input.confirmationText ?? "").trim().toUpperCase() !== "DELETE") {
      throw new ValidationError("Please type DELETE to confirm deletion request.");
    }
  }

  if (input.profileId) {
    const owned = await cols.profiles.findOne(
      { id: input.profileId, accountId: principal.accountId },
      { projection: { id: 1 } },
    );
    if (!owned) throw new NotFoundError("Profile not found");
  }

  const requestId = generateId();

  if (input.kind === "export") {
    const [acctRow, profRows, caseRows, consentRows] = await Promise.all([
      cols.accounts.findOne({ id: principal.accountId }),
      cols.profiles.findAll({ accountId: principal.accountId }),
      cols.cases.findAll(
        { accountId: principal.accountId },
        { projection: { _id: 0, id: 1, refCode: 1, state: 1, closedOutcome: 1, createdAt: 1 } },
      ),
      cols.consentRecords.findAll({ recordedViaAccountId: principal.accountId }),
    ]);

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
          dobIso: decryptField("profiles", "dob_enc", p.id, asBuffer(p.dobEnc)),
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
    const stored = await encryptAndStoreFile(Buffer.from(exportJson, "utf8"), {
      filesDir: input.filesDir,
      gridFs: input.gridFs ?? conn?.gridFs,
    });

    await withTransaction(async (txDb) => {
      const txCols = getCollections(txDb);
      await txCols.privacyRequests.insertOne({
        _id: requestId,
        id: requestId,
        accountId: principal.accountId,
        profileId: input.profileId ?? null,
        kind: "export",
        detailsEnc: null,
        status: "completed",
        legalHoldReason: null,
        requestedAt: now,
        completedAt: now,
        handledBy: null,
      });

      await txCols.dataExports.insertOne({
        _id: exportId,
        id: exportId,
        privacyRequestId: requestId,
        fileKey: stored.fileKey,
        wrappedDek: stored.wrappedDek,
        expiresAt: now + 24 * 60 * 60 * 1000,
        downloadedAt: null,
      });

      await writeAuditInTx(principal, txDb, {
        action: "export.create",
        entityType: "privacy_request",
        entityId: requestId,
        outcome: "success",
      });
    }, db);

    return { requestId, status: "completed", exportId };
  }

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.privacyRequests.insertOne({
      _id: requestId,
      id: requestId,
      accountId: principal.accountId,
      profileId: input.profileId ?? null,
      kind: input.kind,
      detailsEnc: input.details?.trim()
        ? encryptField("privacy_requests", "details_enc", requestId, input.details.trim())
        : null,
      status: "requested",
      legalHoldReason: null,
      requestedAt: now,
      completedAt: null,
      handledBy: null,
    });

    const alertId = generateId();
    await txCols.staffAlerts.insertOne({
      _id: alertId,
      id: alertId,
      kind: "desk_lead_review",
      targetRole: "admin",
      caseId: null,
      staffUserId: null,
      createdAt: now,
      acknowledgedBy: null,
      acknowledgedAt: null,
    });

    if (input.kind === "delete_account") {
      const rfId = generateId();
      await txCols.riskFlags.insertOne({
        _id: rfId,
        id: rfId,
        accountId: principal.accountId,
        kind: "detail_mismatch",
        detail: `Account deletion requested (${requestId})`,
        status: "open",
        createdAt: now,
        reviewedBy: null,
      });
    }

    await writeAuditInTx(principal, txDb, {
      action: `privacy.${input.kind}_requested`,
      entityType: "privacy_request",
      entityId: requestId,
      outcome: "success",
    });
  }, db);

  return { requestId, status: "requested" };
}

export async function downloadMemberDataExport(
  principal: MemberPrincipal,
  exportId: string,
  options: { now?: number; db?: Db; filesDir?: string; gridFs?: GridFSBucket } = {},
): Promise<{ filename: string; content: string }> {
  const conn = options.db && (options.filesDir || options.gridFs) ? null : await getDbConnection();
  const db = options.db ?? conn!.db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  const expRow = await cols.dataExports.findOne({ id: exportId });
  const reqRow = expRow
    ? await cols.privacyRequests.findOne({ id: expRow.privacyRequestId })
    : null;

  if (!expRow || !reqRow || reqRow.accountId !== principal.accountId) {
    throw new NotFoundError("Export not found");
  }
  if (expRow.expiresAt < now) {
    throw new ConflictError("Data export link has expired; request a new export");
  }

  const bytes = await readAndDecryptFile(expRow.fileKey, asBuffer(expRow.wrappedDek), {
    filesDir: options.filesDir,
    gridFs: options.gridFs ?? conn?.gridFs,
  });

  await cols.dataExports.updateOne(
    { id: exportId },
    { $set: { downloadedAt: now } },
  );

  return {
    filename: `lifepartner24-export-${exportId}.json`,
    content: bytes.toString("utf8"),
  };
}

export async function deleteOwnAccountCompletely(
  principal: MemberPrincipal,
  input: {
    currentPassword: string;
    confirmationText: string;
    db?: Db;
    filesDir?: string;
    gridFs?: GridFSBucket;
  },
): Promise<{ deleted: true }> {
  if (principal.kind !== "member") {
    throw new UnauthorizedError("Member authentication required");
  }
  if ((input.confirmationText ?? "").trim().toUpperCase() !== "DELETE") {
    throw new ValidationError("Please type DELETE to confirm permanent account deletion.");
  }

  const conn = input.db && (input.filesDir || input.gridFs) ? null : await getDbConnection();
  const db = input.db ?? conn!.db;
  const cols = getCollections(db);

  const acct = await cols.accounts.findOne({ id: principal.accountId, deletedAt: null });
  if (!acct) {
    throw new NotFoundError("Account not found");
  }
  if (acct.passwordHash) {
    const ok = await argon2Verify(acct.passwordHash, input.currentPassword).catch(() => false);
    if (!ok) {
      throw new UnauthorizedError("Current password is incorrect");
    }
  }

  const [profileRows, caseRows, privacyReqRows] = await Promise.all([
    cols.profiles.findAll({ accountId: principal.accountId }, { projection: { id: 1 } }),
    cols.cases.findAll({ accountId: principal.accountId }, { projection: { id: 1 } }),
    cols.privacyRequests.findAll({ accountId: principal.accountId }, { projection: { id: 1 } }),
  ]);

  const profileIds = profileRows.map((p) => p.id);
  const caseIds = caseRows.map((c) => c.id);
  const privacyReqIds = privacyReqRows.map((r) => r.id);

  const [photoRows, docRows, exportRows, introRows, affectedSuggestions] = await Promise.all([
    profileIds.length > 0
      ? cols.photos.findAll(
          { profileId: { $in: profileIds } },
          { projection: { id: 1, fileKey: 1, variants: 1 } },
        )
      : Promise.resolve([]),
    profileIds.length > 0
      ? cols.documents.findAll(
          { profileId: { $in: profileIds } },
          { projection: { id: 1, fileKey: 1, pagesJson: 1 } },
        )
      : Promise.resolve([]),
    privacyReqIds.length > 0
      ? cols.dataExports.findAll(
          { privacyRequestId: { $in: privacyReqIds } },
          { projection: { fileKey: 1 } },
        )
      : Promise.resolve([]),
    profileIds.length > 0
      ? cols.introductions.findAll(
          { $or: [{ aProfileId: { $in: profileIds } }, { bProfileId: { $in: profileIds } }] },
          { projection: { id: 1, aProfileId: 1, bProfileId: 1, aCaseId: 1, bCaseId: 1 } },
        )
      : Promise.resolve([]),
    profileIds.length > 0
      ? cols.suggestions.findAll(
          {
            status: { $in: ["notified", "pending", "mutual_acceptance"] },
            $or: [
              { profileId: { $in: profileIds } },
              { candidateProfileId: { $in: profileIds } },
            ],
          },
          { projection: { id: 1, profileId: 1, candidateProfileId: 1, status: 1 } },
        )
      : Promise.resolve([]),
  ]);

  const photoIds = photoRows.map((p) => p.id);
  const introIds = introRows.map((i) => i.id);
  const myProfileSet = new Set(profileIds);
  const matchedOtherProfileIds = Array.from(
    new Set([
      ...introRows.flatMap((i) =>
        [i.aProfileId, i.bProfileId].filter((pid) => !myProfileSet.has(pid)),
      ),
      ...affectedSuggestions
        .filter((s) => s.status === "mutual_acceptance")
        .flatMap((s) => [s.profileId, s.candidateProfileId].filter((pid) => !myProfileSet.has(pid))),
    ]),
  );

  const fileKeys = new Set<string>();
  for (const p of photoRows) {
    fileKeys.add(p.fileKey);
    try {
      const variants = JSON.parse(p.variants) as Record<string, { fileKey?: string }>;
      for (const v of Object.values(variants)) {
        if (v?.fileKey) fileKeys.add(v.fileKey);
      }
    } catch {
      // ignore malformed variants
    }
  }
  for (const d of docRows) {
    fileKeys.add(d.fileKey);
    try {
      const pages = JSON.parse(d.pagesJson) as Array<{ fileKey?: string }>;
      for (const pg of pages) {
        if (pg?.fileKey) fileKeys.add(pg.fileKey);
      }
    } catch {
      // ignore malformed pages
    }
  }
  for (const e of exportRows) {
    fileKeys.add(e.fileKey);
  }

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);

    if (photoIds.length > 0) {
      await txCols.photoHashBands.deleteMany({ photoId: { $in: photoIds } });
    }
    if (profileIds.length > 0) {
      await Promise.all([
        txCols.photos.deleteMany({ profileId: { $in: profileIds } }),
        txCols.documents.deleteMany({ profileId: { $in: profileIds } }),
        txCols.profileBiodata.deleteMany({ profileId: { $in: profileIds } }),
        txCols.partnerPreferences.deleteMany({ profileId: { $in: profileIds } }),
        txCols.profileVisibility.deleteMany({ profileId: { $in: profileIds } }),
        txCols.profileSearch.deleteMany({ profileId: { $in: profileIds } }),
        txCols.profileShortlists.deleteMany({
          $or: [{ profileId: { $in: profileIds } }, { targetProfileId: { $in: profileIds } }],
        }),
        txCols.profileViews.deleteMany({
          $or: [
            { viewerProfileId: { $in: profileIds } },
            { targetProfileId: { $in: profileIds } },
          ],
        }),
        txCols.duplicateFlags.deleteMany({
          $or: [{ profileId: { $in: profileIds } }, { otherProfileId: { $in: profileIds } }],
        }),
        txCols.suggestions.deleteMany({
          $or: [
            { profileId: { $in: profileIds } },
            { candidateProfileId: { $in: profileIds } },
          ],
        }),
        txCols.introductions.deleteMany({
          $or: [{ aProfileId: { $in: profileIds } }, { bProfileId: { $in: profileIds } }],
        }),
      ]);
    }
    if (introIds.length > 0) {
      await txCols.meetings.deleteMany({ introductionId: { $in: introIds } });
    }

    if (matchedOtherProfileIds.length > 0) {
      const nowMs = Date.now();
      const otherProfiles = await txCols.profiles.findAll({
        id: { $in: matchedOtherProfileIds },
        deletedAt: null,
      });
      const notifiedAccounts = new Set<string>();
      for (const op of otherProfiles) {
        if (!notifiedAccounts.has(op.accountId)) {
          notifiedAccounts.add(op.accountId);
          await enqueueNotificationInTx(principal, txDb, {
            accountId: op.accountId,
            templateKey: "stage2_unlocked",
            channel: "in_app",
            vars: {
              ref: "A matched member has deleted their account, so that match was closed and your profile remains active in Find Matches.",
            },
            now: nowMs,
          });
        }
        if (op.currentCaseId) {
          const otherCase = await txCols.cases.findOne({ id: op.currentCaseId });
          if (
            otherCase &&
            ["MatchSuggested", "MemberInterested", "CounterpartyFlagged", "BothConsented", "MeetingScheduled"].includes(
              otherCase.state,
            )
          ) {
            const remainingIntro = await txCols.introductions.findOne({
              state: { $in: ["consented", "shared", "meeting"] },
              $or: [{ aProfileId: op.id }, { bProfileId: op.id }],
            });
            if (!remainingIntro) {
              await txCols.cases.updateOne(
                { id: otherCase.id },
                { $set: { state: "Active", version: otherCase.version + 1, updatedAt: nowMs } },
              );
            }
          }
        }
      }
    }
    if (caseIds.length > 0) {
      await Promise.all([
        txCols.callbackRequests.deleteMany({ caseId: { $in: caseIds } }),
        txCols.staffAlerts.deleteMany({ caseId: { $in: caseIds } }),
      ]);
    }
    if (privacyReqIds.length > 0) {
      await txCols.dataExports.deleteMany({ privacyRequestId: { $in: privacyReqIds } });
    }

    await Promise.all([
      txCols.callbackRequests.deleteMany({ accountId: principal.accountId }),
      txCols.intakeDrafts.deleteMany({ accountId: principal.accountId }),
      txCols.notifications.deleteMany({ accountId: principal.accountId }),
      txCols.notificationPreferences.deleteMany({ accountId: principal.accountId }),
      txCols.riskFlags.deleteMany({ accountId: principal.accountId }),
      txCols.privacyRequests.deleteMany({ accountId: principal.accountId }),
      txCols.cases.deleteMany({ accountId: principal.accountId }),
      txCols.profiles.deleteMany({ accountId: principal.accountId }),
      txCols.passwordResetTokens.deleteMany({ accountId: principal.accountId }),
      txCols.emailVerificationTokens.deleteMany({ accountId: principal.accountId }),
      txCols.memberSessions.deleteMany({ accountId: principal.accountId }),
      txCols.accounts.deleteOne({ id: principal.accountId }),
    ]);

    await writeAuditInTx(principal, txDb, {
      action: "account.self_deleted",
      entityType: "account",
      entityId: principal.accountId,
      outcome: "success",
      metadata: {
        deletedProfiles: profileIds.length,
        deletedCases: caseIds.length,
      },
    });
  }, db);

  const storageOpts = {
    filesDir: input.filesDir,
    gridFs: input.gridFs ?? conn?.gridFs,
  };
  for (const key of fileKeys) {
    try {
      await deleteStoredFile(key, storageOpts);
    } catch {
      // Best-effort blob cleanup after DB transaction succeeded
    }
  }

  return { deleted: true };
}
