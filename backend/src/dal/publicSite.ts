import type { Db, GridFSBucket } from "mongodb";
import { isTemporaryDeploymentMode } from "@/config/deployment";
import { getEnv } from "@/config/env";
import { asBuffer, getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import { ensureCommunityLookups } from "@/db/communityLookups";
import { sharedCache } from "@/services/cache";
import {
  decryptField,
  encryptField,
  generateId,
  hmacKeyedHash,
  normalizePhoneIN,
} from "@/services/crypto";
import { readAndDecryptFile } from "@/services/uploadPipeline";
import { writeAuditInTx } from "./audit";
import { consumeDurableRateLimit } from "./rateLimit";
import { NotFoundError, ValidationError, type Principal } from "./types";

export interface PublicLookupItem {
  id: string;
  listKey: string;
  parentId: string | null;
  labelEn: string;
  labelTe: string | null;
  labelHi: string | null;
  rank: number;
}

export interface PublicNavVisibility {
  about: boolean;
  plans: boolean;
  faq: boolean;
  successStories: boolean;
}

export interface PublicPlanSummary {
  id: string;
  key: string;
  name: string;
  pricePaise: number;
  gstRateBp: number;
  validityDays: number;
  inclusions: string[];
}

export async function getPublicNavVisibility(
  _principal: Principal,
  options: { db?: Db } = {},
): Promise<PublicNavVisibility> {
  if (isTemporaryDeploymentMode()) {
    return {
      about: true,
      plans: true,
      faq: true,
      successStories: false,
    };
  }
  const cached = !options.db
    ? sharedCache.get<PublicNavVisibility>("public:nav_visibility")
    : undefined;
  if (cached) return cached;

  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const [aboutRow, planRow, faqRow, storyRow] = await Promise.all([
    cols.contentPages.findOne({ slug: "about", status: "published" }, { projection: { id: 1 } }),
    cols.plans.findOne({ isPublic: 1, active: 1 }, { projection: { id: 1 } }),
    cols.faqItems.findOne({ published: 1 }, { projection: { id: 1 } }),
    cols.successStories.findOne({ published: 1 }, { projection: { id: 1 } }),
  ]);

  const visibility: PublicNavVisibility = {
    about: Boolean(aboutRow),
    plans: Boolean(planRow),
    faq: Boolean(faqRow),
    successStories: Boolean(storyRow),
  };

  if (!options.db) {
    sharedCache.set("public:nav_visibility", visibility, 60 * 1000);
  }
  return visibility;
}

export async function getPublicLookups(
  _principal: Principal,
  options: { db?: Db } = {},
): Promise<Record<string, PublicLookupItem[]>> {
  const cached = !options.db
    ? sharedCache.get<Record<string, PublicLookupItem[]>>("public:lookups")
    : undefined;
  if (cached) return cached;

  const db = options.db ?? (await getDbConnection()).db;
  if (!options.db) {
    await ensureCommunityLookups(db);
  }
  const cols = getCollections(db);
  const rows = await cols.lookupItems.findAll(
    { active: 1 },
    {
      sort: { listKey: 1, rank: 1, labelEn: 1 },
      projection: {
        _id: 0,
        id: 1,
        listKey: 1,
        parentId: 1,
        labelEn: 1,
        labelTe: 1,
        labelHi: 1,
        rank: 1,
      },
    },
  );

  const grouped: Record<string, PublicLookupItem[]> = {};
  for (const row of rows) {
    const arr = grouped[row.listKey] ?? [];
    arr.push(row);
    grouped[row.listKey] = arr;
  }

  if (!options.db) {
    sharedCache.set("public:lookups", grouped, 5 * 60 * 1000);
  }
  return grouped;
}

export async function getPublishedContentPage(
  _principal: Principal,
  slug: string,
  locale = "en",
  options: { db?: Db } = {},
) {
  if (isTemporaryDeploymentMode() && slug === "about") {
    return {
      id: "preview-about",
      slug: "about",
      locale,
      title: "About Lifepartner24",
      bodyMd:
        "Lifepartner24 is a privacy-first matrimonial platform in Hyderabad, offering personally guided matchmaking and family introductions.\n\nPublic profile services, verification records and submitted information remain unavailable while this temporary preview is active.",
      updatedAt: 0,
    };
  }
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  return cols.contentPages.findOne(
    { slug, locale, status: "published" },
    {
      projection: {
        _id: 0,
        id: 1,
        slug: 1,
        locale: 1,
        title: 1,
        bodyMd: 1,
        updatedAt: 1,
      },
    },
  );
}

export async function listPublicPlans(
  _principal: Principal,
  options: { db?: Db } = {},
): Promise<PublicPlanSummary[]> {
  if (isTemporaryDeploymentMode()) return [];
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const rows = await cols.plans.findAll(
    { isPublic: 1, active: 1 },
    { sort: { sortOrder: 1, pricePaise: 1 } },
  );

  return rows.map((row) => {
    let parsedInclusions: string[] = [];
    try {
      const candidate = JSON.parse(row.inclusions);
      if (Array.isArray(candidate)) {
        parsedInclusions = candidate.map((x) => String(x));
      }
    } catch {
      parsedInclusions = row.inclusions ? [row.inclusions] : [];
    }
    return {
      id: row.id,
      key: row.key,
      name: row.name,
      pricePaise: row.pricePaise,
      gstRateBp: row.gstRateBp,
      validityDays: row.validityDays,
      inclusions: parsedInclusions,
    };
  });
}

export async function listPublishedFaqs(
  _principal: Principal,
  locale = "en",
  options: { db?: Db } = {},
) {
  if (isTemporaryDeploymentMode()) {
    return [
      {
        id: "preview-faq-1",
        category: "General",
        question: "Is registration available in this preview?",
        answerMd:
          "Registration and account services are disabled in this temporary public preview.",
        sortOrder: 1,
      },
      {
        id: "preview-faq-2",
        category: "Privacy",
        question: "Will a preview submission be stored?",
        answerMd:
          "No. Temporary preview mode does not store user details, registrations or enquiries.",
        sortOrder: 2,
      },
    ];
  }
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  return cols.faqItems.findAll(
    { published: 1, locale },
    {
      sort: { sortOrder: 1, updatedAt: 1 },
      projection: { _id: 0, id: 1, category: 1, question: 1, answerMd: 1, sortOrder: 1 },
    },
  );
}

export async function listPublishedSuccessStories(
  _principal: Principal,
  locale = "en",
  options: { db?: Db } = {},
) {
  if (isTemporaryDeploymentMode()) return [];
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  return cols.successStories.findAll(
    { published: 1, locale },
    {
      sort: { updatedAt: -1 },
      projection: { _id: 0, id: 1, title: 1, summaryMd: 1, updatedAt: 1 },
    },
  );
}

export async function submitContactMessage(
  principal: Principal,
  input: {
    name: string;
    phone: string;
    email?: string | null;
    topic: string;
    message: string;
    consentAccepted: boolean;
    now?: number;
    db?: Db;
  },
): Promise<{ id: string }> {
  if (!input.consentAccepted) {
    throw new ValidationError("Please accept the privacy notice before submitting.");
  }
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  const env = getEnv();
  const phoneE164 = normalizePhoneIN(input.phone);
  const ipHash =
    principal.kind === "anonymous" || principal.kind === "member" || principal.kind === "staff"
      ? principal.ipHash ?? hmacKeyedHash(env.HMAC_PEPPER, "unknown")
      : hmacKeyedHash(env.HMAC_PEPPER, "system");

  await consumeDurableRateLimit(
    principal,
    {
      bucketKey: `contact:ip:${ipHash.toString("hex").slice(0, 24)}`,
      windowMs: 60 * 60 * 1000,
      maxRequests: 10,
    },
    { now, db },
  );

  const id = generateId();
  const cleanName = input.name.trim();
  const cleanTopic = input.topic.trim();
  const cleanMessage = input.message.trim();
  const cleanEmail = input.email?.trim() || null;

  if (cleanName.length < 2 || cleanName.length > 100) {
    throw new ValidationError("Please enter a valid name (2-100 characters).");
  }
  if (cleanTopic.length < 2 || cleanTopic.length > 120) {
    throw new ValidationError("Please choose or enter a topic.");
  }
  if (cleanMessage.length < 10 || cleanMessage.length > 2000) {
    throw new ValidationError("Please write a brief message (10-2000 characters).");
  }

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.contactMessages.insertOne({
      _id: id,
      id,
      name: cleanName,
      phoneHash: hmacKeyedHash(env.HMAC_PEPPER, phoneE164),
      phoneEnc: encryptField("contact_messages", "phone_enc", id, phoneE164),
      emailEnc: cleanEmail
        ? encryptField("contact_messages", "email_enc", id, cleanEmail)
        : null,
      topic: cleanTopic,
      messageEnc: encryptField("contact_messages", "message_enc", id, cleanMessage),
      consentAt: now,
      status: "new",
      assignedTo: null,
      notesEnc: null,
      createdAt: now,
      updatedAt: now,
      ipHash,
    });

    await writeAuditInTx(principal, txDb, {
      action: "contact.submit",
      entityType: "contact_message",
      entityId: id,
      outcome: "success",
      metadata: { topic: cleanTopic },
    });
  }, db);

  return { id };
}

export interface FeaturedPublicProfile {
  profileId: string;
  displayName: string;
  age: number;
  profession: string;
  location: string;
  isPremium: boolean;
  photoUrl: string | null;
}

export interface PublicProfileDetail {
  profileId: string;
  displayName: string;
  gender: string;
  age: number;
  maritalStatus: string;
  heightCm: number | null;
  diet: string | null;
  religionLabel: string | null;
  communityLabel: string | null;
  motherTongueLabel: string | null;
  educationSummary: string | null;
  qualificationLabel: string | null;
  institution: string | null;
  profession: string | null;
  designation: string | null;
  employer: string | null;
  location: string;
  workLocation: string | null;
  familyDetails: {
    fatherOccupation?: string;
    motherOccupation?: string;
    siblings?: string;
    nativePlace?: string;
    familyValues?: string;
  } | null;
  preferences: {
    ageMin: number;
    ageMax: number;
    heightMinCm: number | null;
    heightMaxCm: number | null;
    maritalStatuses: string[];
    otherExpectations: string | null;
  } | null;
  isPremium: boolean;
  photoUrl: string | null;
}

const PUBLIC_ACTIVE_STATES = [
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
];

function computeAgeFromBirthYm(birthYm: number, nowMs: number): number {
  const birthYear = Math.floor(birthYm / 100);
  const birthMonth = birthYm % 100;
  const nowDate = new Date(nowMs);
  let age = nowDate.getUTCFullYear() - birthYear;
  if (nowDate.getUTCMonth() + 1 < birthMonth) {
    age -= 1;
  }
  return Math.max(18, age);
}

export async function getPublicFeaturedProfiles(
  _principal: Principal,
  options: { limit?: number; now?: number; db?: Db } = {},
): Promise<FeaturedPublicProfile[]> {
  if (isTemporaryDeploymentMode()) return [];
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  const limit = Math.min(Math.max(options.limit ?? 8, 1), 16);

  const candidateProfiles = await cols.profiles.findAll(
    {
      isMatchable: 1,
      showcasePublic: 1,
      deletedAt: null,
      pausedAt: null,
    },
    { sort: { updatedAt: -1 }, limit: limit * 2 },
  );
  if (candidateProfiles.length === 0) return [];

  const caseIds = candidateProfiles
    .map((p) => p.currentCaseId)
    .filter((id): id is string => Boolean(id));
  const activeCases =
    caseIds.length > 0
      ? await cols.cases.findAll({
          id: { $in: caseIds },
          state: { $in: PUBLIC_ACTIVE_STATES },
        })
      : [];
  const caseById = new Map(activeCases.map((c) => [c.id, c]));

  const activeProfiles = candidateProfiles
    .filter((p) => p.currentCaseId && caseById.has(p.currentCaseId))
    .slice(0, limit);
  if (activeProfiles.length === 0) return [];

  const activeProfIds = activeProfiles.map((p) => p.id);
  const [approvedPhotos, lookupRows] = await Promise.all([
    cols.photos.findAll(
      {
        profileId: { $in: activeProfIds },
        moderationStatus: "approved",
        deletedAt: null,
      },
      { sort: { isPrimary: -1, sortOrder: 1 } },
    ),
    cols.lookupItems.findAll({}, { projection: { id: 1, labelEn: 1 } }),
  ]);

  const primaryPhotoMap = new Map<string, string>();
  for (const ph of approvedPhotos) {
    if (!primaryPhotoMap.has(ph.profileId)) {
      primaryPhotoMap.set(ph.profileId, ph.id);
    }
  }
  const labelMap = new Map(lookupRows.map((l) => [l.id, l.labelEn]));

  return activeProfiles.map((r) => {
    const c = caseById.get(r.currentCaseId!)!;
    const cityLabel = r.cityId ? labelMap.get(r.cityId) : null;
    const stateLabel = labelMap.get(r.stateId) ?? null;
    const location = [cityLabel, stateLabel].filter(Boolean).join(", ") || "India";
    const profession =
      r.occupationSummary?.trim() ||
      (r.occupationId ? labelMap.get(r.occupationId) : null) ||
      "Member";
    const isPremium = Boolean(
      c.planId && (!c.membershipExpiresAt || c.membershipExpiresAt > now),
    );
    const primaryPhotoId = primaryPhotoMap.get(r.id) ?? null;
    return {
      profileId: r.id,
      displayName: r.subjectName,
      age: computeAgeFromBirthYm(r.birthYm, now),
      profession,
      location,
      isPremium,
      photoUrl: primaryPhotoId ? `/api/public/photos/${primaryPhotoId}` : null,
    };
  });
}

export async function getPublicProfileDetail(
  _principal: Principal,
  profileId: string,
  options: { now?: number; db?: Db } = {},
): Promise<PublicProfileDetail> {
  if (isTemporaryDeploymentMode()) {
    throw new NotFoundError("Profile preview is unavailable");
  }
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  const p = await cols.profiles.findOne({
    id: profileId,
    isMatchable: 1,
    showcasePublic: 1,
    deletedAt: null,
    pausedAt: null,
  });
  const caseRow = p?.currentCaseId
    ? await cols.cases.findOne({
        id: p.currentCaseId,
        state: { $in: PUBLIC_ACTIVE_STATES },
      })
    : null;

  if (!p || !caseRow) {
    throw new NotFoundError("Profile not found");
  }

  const [biodata, pref, visRows, lookupRows, primaryPhoto] = await Promise.all([
    cols.profileBiodata.findOne({ profileId: p.id }),
    cols.partnerPreferences.findOne({ profileId: p.id }),
    cols.profileVisibility.findAll({ profileId: p.id }),
    cols.lookupItems.findAll({}, { projection: { id: 1, labelEn: 1 } }),
    cols.photos
      .find(
        { profileId: p.id, moderationStatus: "approved", deletedAt: null },
        { sort: { isPrimary: -1, sortOrder: 1 }, limit: 1 },
      )
      .next(),
  ]);

  const visMap = new Map(visRows.map((v) => [v.fieldGroup, v.level]));
  const labelMap = new Map(lookupRows.map((l) => [l.id, l.labelEn]));

  const allowReligion = visMap.get("religion") !== "staff_only";
  const allowCaste = visMap.get("caste") !== "staff_only";
  const allowFamily = visMap.get("family") !== "staff_only";

  let familyDetails: PublicProfileDetail["familyDetails"] = null;
  if (allowFamily && biodata?.familyEnc) {
    try {
      familyDetails = JSON.parse(
        decryptField("profile_biodata", "family_enc", p.id, asBuffer(biodata.familyEnc)),
      ) as PublicProfileDetail["familyDetails"];
    } catch {
      familyDetails = null;
    }
  }

  const cityLabel = p.cityId ? labelMap.get(p.cityId) : null;
  const stateLabel = labelMap.get(p.stateId) ?? null;
  const location = [cityLabel, stateLabel].filter(Boolean).join(", ") || "India";

  return {
    profileId: p.id,
    displayName: p.subjectName,
    gender: p.gender,
    age: computeAgeFromBirthYm(p.birthYm, now),
    maritalStatus: p.maritalStatus,
    heightCm: p.heightCm,
    diet: p.diet,
    religionLabel: allowReligion ? (labelMap.get(p.religionId) ?? null) : null,
    communityLabel: allowCaste
      ? (p.casteId
          ? (labelMap.get(p.casteId) ?? null)
          : p.denominationId
            ? (labelMap.get(p.denominationId) ?? null)
            : p.communityOther)
      : null,
    motherTongueLabel: p.motherTongueId ? (labelMap.get(p.motherTongueId) ?? null) : null,
    educationSummary: p.educationSummary,
    qualificationLabel: biodata?.highestQualificationId
      ? (labelMap.get(biodata.highestQualificationId) ?? null)
      : null,
    institution: biodata?.institution ?? null,
    profession:
      p.occupationSummary?.trim() ||
      (p.occupationId ? (labelMap.get(p.occupationId) ?? null) : null),
    designation: biodata?.designation ?? null,
    employer: biodata?.employer ?? null,
    location,
    workLocation: biodata?.workCityId ? (labelMap.get(biodata.workCityId) ?? null) : null,
    familyDetails,
    preferences: pref
      ? {
          ageMin: pref.ageMin,
          ageMax: pref.ageMax,
          heightMinCm: pref.heightMinCm,
          heightMaxCm: pref.heightMaxCm,
          maritalStatuses: JSON.parse(pref.maritalStatuses) as string[],
          otherExpectations: pref.otherExpectations,
        }
      : null,
    isPremium: Boolean(
      caseRow.planId && (!caseRow.membershipExpiresAt || caseRow.membershipExpiresAt > now),
    ),
    photoUrl: primaryPhoto ? `/api/public/photos/${primaryPhoto.id}` : null,
  };
}

export async function readPublicShowcasePhoto(
  _principal: Principal,
  photoId: string,
  options: { filesDir?: string; gridFs?: GridFSBucket; db?: Db } = {},
): Promise<{ bytes: Buffer; contentType: string }> {
  const conn = options.db && (options.filesDir || options.gridFs) ? null : await getDbConnection();
  const db = options.db ?? conn!.db;
  const cols = getCollections(db);

  const photo = await cols.photos.findOne({ id: photoId, deletedAt: null });
  if (!photo || photo.moderationStatus !== "approved") {
    throw new NotFoundError("Photo not found");
  }

  const profile = await cols.profiles.findOne({ id: photo.profileId });
  const caseRow = profile?.currentCaseId
    ? await cols.cases.findOne({ id: profile.currentCaseId })
    : null;

  if (
    !profile ||
    !caseRow ||
    profile.isMatchable !== 1 ||
    profile.showcasePublic !== 1 ||
    profile.deletedAt !== null ||
    profile.pausedAt !== null ||
    !PUBLIC_ACTIVE_STATES.includes(caseRow.state)
  ) {
    throw new NotFoundError("Photo not found");
  }

  const variants = JSON.parse(photo.variants) as {
    webp: { fileKey: string; wrappedDekHex: string };
  };
  const bytes = await readAndDecryptFile(
    variants.webp.fileKey,
    Buffer.from(variants.webp.wrappedDekHex, "hex"),
    { filesDir: options.filesDir, gridFs: options.gridFs ?? conn?.gridFs },
  );
  return { bytes, contentType: "image/webp" };
}

export async function submitEventEnquiry(
  principal: Principal,
  input: {
    name: string;
    phone: string;
    email?: string | null;
    eventType: string;
    eventDate?: string | null;
    city?: string | null;
    message: string;
    consentAccepted: boolean;
    now?: number;
    db?: Db;
  },
): Promise<{ id: string }> {
  if (!input.consentAccepted) {
    throw new ValidationError("Please accept the privacy notice before submitting.");
  }
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  const env = getEnv();
  const phoneE164 = normalizePhoneIN(input.phone);
  const ipHash =
    principal.kind === "anonymous" || principal.kind === "member" || principal.kind === "staff"
      ? principal.ipHash ?? hmacKeyedHash(env.HMAC_PEPPER, "unknown")
      : hmacKeyedHash(env.HMAC_PEPPER, "system");

  await consumeDurableRateLimit(
    principal,
    {
      bucketKey: `event_enquiry:ip:${ipHash.toString("hex").slice(0, 24)}`,
      windowMs: 60 * 60 * 1000,
      maxRequests: 10,
    },
    { now, db },
  );

  const id = generateId();
  const cleanName = input.name.trim();
  const cleanEventType = input.eventType.trim();
  const cleanMessage = input.message.trim();
  const cleanEmail = input.email?.trim() || null;

  if (cleanName.length < 2 || cleanName.length > 100) {
    throw new ValidationError("Please enter a valid name (2-100 characters).");
  }
  if (cleanEventType.length < 2 || cleanEventType.length > 120) {
    throw new ValidationError("Please specify the event type.");
  }
  if (cleanMessage.length < 10 || cleanMessage.length > 2000) {
    throw new ValidationError("Please share brief event requirements (10-2000 characters).");
  }

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.eventEnquiries.insertOne({
      _id: id,
      id,
      name: cleanName,
      phoneHash: hmacKeyedHash(env.HMAC_PEPPER, phoneE164),
      phoneEnc: encryptField("event_enquiries", "phone_enc", id, phoneE164),
      emailEnc: cleanEmail
        ? encryptField("event_enquiries", "email_enc", id, cleanEmail)
        : null,
      eventType: cleanEventType,
      eventDate: input.eventDate?.trim() || null,
      city: input.city?.trim() || null,
      messageEnc: encryptField("event_enquiries", "message_enc", id, cleanMessage),
      consentAt: now,
      status: "new",
      assignedTo: null,
      notesEnc: null,
      createdAt: now,
      updatedAt: now,
      ipHash,
    });

    await writeAuditInTx(principal, txDb, {
      action: "event_enquiry.submit",
      entityType: "event_enquiry",
      entityId: id,
      outcome: "success",
      metadata: { eventType: cleanEventType },
    });
  }, db);

  return { id };
}
