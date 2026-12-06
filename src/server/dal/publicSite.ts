import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getEnv } from "@/server/config/env";
import { getDbConnection, type AppDb } from "@/server/db/client";
import { ensureCommunityLookups } from "@/server/db/communityLookups";
import {
  cases,
  contactMessages,
  contentPages,
  eventEnquiries,
  faqItems,
  lookupItems,
  partnerPreferences,
  photos,
  plans,
  profileBiodata,
  profiles,
  profileVisibility,
  successStories,
} from "@/server/db/schema";
import { sharedCache } from "@/server/services/cache";
import { readAndDecryptFile } from "@/server/services/uploadPipeline";
import {
  decryptField,
  encryptField,
  generateId,
  hmacKeyedHash,
  normalizePhoneIN,
} from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { consumeDurableRateLimit } from "./rateLimit";
import { NotFoundError, ValidationError, type Principal } from "./types";
import { isTemporaryDeploymentMode } from "@/server/config/deployment";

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

export function getPublicNavVisibility(
  _principal: Principal,
  options: { db?: AppDb } = {},
): PublicNavVisibility {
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

  const db = options.db ?? getDbConnection().db;
  const aboutRow = db
    .select({ id: contentPages.id })
    .from(contentPages)
    .where(and(eq(contentPages.slug, "about"), eq(contentPages.status, "published")))
    .limit(1)
    .get();
  const planRow = db
    .select({ id: plans.id })
    .from(plans)
    .where(and(eq(plans.isPublic, 1), eq(plans.active, 1)))
    .limit(1)
    .get();
  const faqRow = db
    .select({ id: faqItems.id })
    .from(faqItems)
    .where(eq(faqItems.published, 1))
    .limit(1)
    .get();
  const storyRow = db
    .select({ id: successStories.id })
    .from(successStories)
    .where(eq(successStories.published, 1))
    .limit(1)
    .get();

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

export function getPublicLookups(
  _principal: Principal,
  options: { db?: AppDb } = {},
): Record<string, PublicLookupItem[]> {
  const cached = !options.db
    ? sharedCache.get<Record<string, PublicLookupItem[]>>("public:lookups")
    : undefined;
  if (cached) return cached;

  const conn = options.db ? null : getDbConnection();
  if (conn) {
    ensureCommunityLookups(conn.sqlite);
  }
  const db = options.db ?? conn!.db;
  const rows = db
    .select({
      id: lookupItems.id,
      listKey: lookupItems.listKey,
      parentId: lookupItems.parentId,
      labelEn: lookupItems.labelEn,
      labelTe: lookupItems.labelTe,
      labelHi: lookupItems.labelHi,
      rank: lookupItems.rank,
    })
    .from(lookupItems)
    .where(eq(lookupItems.active, 1))
    .orderBy(asc(lookupItems.listKey), asc(lookupItems.rank), asc(lookupItems.labelEn))
    .all();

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

export function getPublishedContentPage(
  _principal: Principal,
  slug: string,
  locale = "en",
  options: { db?: AppDb } = {},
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
  const db = options.db ?? getDbConnection().db;
  return (
    db
      .select({
        id: contentPages.id,
        slug: contentPages.slug,
        locale: contentPages.locale,
        title: contentPages.title,
        bodyMd: contentPages.bodyMd,
        updatedAt: contentPages.updatedAt,
      })
      .from(contentPages)
      .where(
        and(
          eq(contentPages.slug, slug),
          eq(contentPages.locale, locale),
          eq(contentPages.status, "published"),
        ),
      )
      .get() ?? null
  );
}

export function listPublicPlans(
  _principal: Principal,
  options: { db?: AppDb } = {},
): PublicPlanSummary[] {
  if (isTemporaryDeploymentMode()) return [];
  const db = options.db ?? getDbConnection().db;
  const rows = db
    .select({
      id: plans.id,
      key: plans.key,
      name: plans.name,
      pricePaise: plans.pricePaise,
      gstRateBp: plans.gstRateBp,
      validityDays: plans.validityDays,
      inclusions: plans.inclusions,
    })
    .from(plans)
    .where(and(eq(plans.isPublic, 1), eq(plans.active, 1)))
    .orderBy(asc(plans.sortOrder), asc(plans.pricePaise))
    .all();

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

export function listPublishedFaqs(
  _principal: Principal,
  locale = "en",
  options: { db?: AppDb } = {},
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
  const db = options.db ?? getDbConnection().db;
  return db
    .select({
      id: faqItems.id,
      category: faqItems.category,
      question: faqItems.question,
      answerMd: faqItems.answerMd,
      sortOrder: faqItems.sortOrder,
    })
    .from(faqItems)
    .where(and(eq(faqItems.published, 1), eq(faqItems.locale, locale)))
    .orderBy(asc(faqItems.sortOrder), asc(faqItems.updatedAt))
    .all();
}

export function listPublishedSuccessStories(
  _principal: Principal,
  locale = "en",
  options: { db?: AppDb } = {},
) {
  if (isTemporaryDeploymentMode()) return [];
  const db = options.db ?? getDbConnection().db;
  return db
    .select({
      id: successStories.id,
      title: successStories.title,
      summaryMd: successStories.summaryMd,
      updatedAt: successStories.updatedAt,
    })
    .from(successStories)
    .where(and(eq(successStories.published, 1), eq(successStories.locale, locale)))
    .orderBy(desc(successStories.updatedAt))
    .all();
}

export function submitContactMessage(
  principal: Principal,
  input: {
    name: string;
    phone: string;
    email?: string | null;
    topic: string;
    message: string;
    consentAccepted: boolean;
    now?: number;
    db?: AppDb;
  },
): { id: string } {
  if (!input.consentAccepted) {
    throw new ValidationError("Please accept the privacy notice before submitting.");
  }
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const env = getEnv();
  const phoneE164 = normalizePhoneIN(input.phone);
  const ipHash =
    principal.kind === "anonymous" || principal.kind === "member" || principal.kind === "staff"
      ? principal.ipHash ?? hmacKeyedHash(env.HMAC_PEPPER, "unknown")
      : hmacKeyedHash(env.HMAC_PEPPER, "system");

  consumeDurableRateLimit(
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

  db.transaction((tx) => {
    tx.insert(contactMessages)
      .values({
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
        createdAt: now,
        updatedAt: now,
        ipHash,
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "contact.submit",
      entityType: "contact_message",
      entityId: id,
      outcome: "success",
      metadata: { topic: cleanTopic },
    });
  });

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

/**
 * Returns real, admin-approved, active member profiles whose owners opted
 * into public featured showcase. Never fabricates data.
 */
export function getPublicFeaturedProfiles(
  _principal: Principal,
  options: { limit?: number; now?: number; db?: AppDb } = {},
): FeaturedPublicProfile[] {
  if (isTemporaryDeploymentMode()) return [];
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const limit = Math.min(Math.max(options.limit ?? 8, 1), 16);

  const rows = db
    .select({
      profileId: profiles.id,
      subjectName: profiles.subjectName,
      birthYm: profiles.birthYm,
      occupationId: profiles.occupationId,
      occupationSummary: profiles.occupationSummary,
      cityId: profiles.cityId,
      stateId: profiles.stateId,
      planId: cases.planId,
      membershipExpiresAt: cases.membershipExpiresAt,
      primaryPhotoId: sql<string | null>`(SELECT ph.id FROM photos ph WHERE ph.profile_id = ${profiles.id} AND ph.moderation_status = 'approved' AND ph.deleted_at IS NULL ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1)`,
    })
    .from(profiles)
    .innerJoin(cases, eq(cases.id, profiles.currentCaseId))
    .where(
      and(
        eq(profiles.isMatchable, 1),
        eq(profiles.showcasePublic, 1),
        isNull(profiles.deletedAt),
        isNull(profiles.pausedAt),
        inArray(cases.state, PUBLIC_ACTIVE_STATES),
      ),
    )
    .orderBy(desc(profiles.updatedAt))
    .limit(limit)
    .all();

  if (rows.length === 0) return [];

  const lookupRows = db
    .select({ id: lookupItems.id, labelEn: lookupItems.labelEn })
    .from(lookupItems)
    .all();
  const labelMap = new Map(lookupRows.map((l) => [l.id, l.labelEn]));

  return rows.map((r) => {
    const cityLabel = r.cityId ? labelMap.get(r.cityId) : null;
    const stateLabel = labelMap.get(r.stateId) ?? null;
    const location = [cityLabel, stateLabel].filter(Boolean).join(", ") || "India";
    const profession =
      r.occupationSummary?.trim() ||
      (r.occupationId ? labelMap.get(r.occupationId) : null) ||
      "Member";
    const isPremium = Boolean(
      r.planId && (!r.membershipExpiresAt || r.membershipExpiresAt > now),
    );
    return {
      profileId: r.profileId,
      displayName: r.subjectName,
      age: computeAgeFromBirthYm(r.birthYm, now),
      profession,
      location,
      isPremium,
      photoUrl: r.primaryPhotoId ? `/api/public/photos/${r.primaryPhotoId}` : null,
    };
  });
}

/**
 * Returns public profile details for an opted-in, active member profile.
 * Respects privacy visibility settings and never exposes phone, email, or address.
 */
export function getPublicProfileDetail(
  _principal: Principal,
  profileId: string,
  options: { now?: number; db?: AppDb } = {},
): PublicProfileDetail {
  if (isTemporaryDeploymentMode()) {
    throw new NotFoundError("Profile preview is unavailable");
  }
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  const row = db
    .select({
      profile: profiles,
      planId: cases.planId,
      membershipExpiresAt: cases.membershipExpiresAt,
      primaryPhotoId: sql<string | null>`(SELECT ph.id FROM photos ph WHERE ph.profile_id = ${profiles.id} AND ph.moderation_status = 'approved' AND ph.deleted_at IS NULL ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1)`,
    })
    .from(profiles)
    .innerJoin(cases, eq(cases.id, profiles.currentCaseId))
    .where(
      and(
        eq(profiles.id, profileId),
        eq(profiles.isMatchable, 1),
        eq(profiles.showcasePublic, 1),
        isNull(profiles.deletedAt),
        isNull(profiles.pausedAt),
        inArray(cases.state, PUBLIC_ACTIVE_STATES),
      ),
    )
    .get();

  if (!row) {
    throw new NotFoundError("Profile not found");
  }

  const p = row.profile;
  const biodata = db
    .select()
    .from(profileBiodata)
    .where(eq(profileBiodata.profileId, p.id))
    .get();
  const pref = db
    .select()
    .from(partnerPreferences)
    .where(eq(partnerPreferences.profileId, p.id))
    .get();
  const visRows = db
    .select()
    .from(profileVisibility)
    .where(eq(profileVisibility.profileId, p.id))
    .all();
  const visMap = new Map(visRows.map((v) => [v.fieldGroup, v.level]));

  const lookupRows = db
    .select({ id: lookupItems.id, labelEn: lookupItems.labelEn })
    .from(lookupItems)
    .all();
  const labelMap = new Map(lookupRows.map((l) => [l.id, l.labelEn]));

  const allowReligion = visMap.get("religion") !== "staff_only";
  const allowCaste = visMap.get("caste") !== "staff_only";
  const allowFamily = visMap.get("family") !== "staff_only";

  let familyDetails: PublicProfileDetail["familyDetails"] = null;
  if (allowFamily && biodata?.familyEnc) {
    try {
      familyDetails = JSON.parse(
        decryptField("profile_biodata", "family_enc", p.id, biodata.familyEnc),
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
      ? (p.casteId ? labelMap.get(p.casteId) ?? null : p.denominationId ? labelMap.get(p.denominationId) ?? null : p.communityOther)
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
      row.planId && (!row.membershipExpiresAt || row.membershipExpiresAt > now),
    ),
    photoUrl: row.primaryPhotoId ? `/api/public/photos/${row.primaryPhotoId}` : null,
  };
}

/**
 * Serves an approved photo ONLY for active, opted-in public showcase profiles.
 */
export function readPublicShowcasePhoto(
  _principal: Principal,
  photoId: string,
  options: { filesDir?: string; db?: AppDb } = {},
): { bytes: Buffer; contentType: string } {
  const db = options.db ?? getDbConnection().db;
  const row = db
    .select({
      photo: photos,
      isMatchable: profiles.isMatchable,
      showcasePublic: profiles.showcasePublic,
      deletedAt: profiles.deletedAt,
      pausedAt: profiles.pausedAt,
      caseState: cases.state,
    })
    .from(photos)
    .innerJoin(profiles, eq(photos.profileId, profiles.id))
    .innerJoin(cases, eq(cases.id, profiles.currentCaseId))
    .where(and(eq(photos.id, photoId), isNull(photos.deletedAt)))
    .get();

  if (
    !row ||
    row.photo.moderationStatus !== "approved" ||
    row.isMatchable !== 1 ||
    row.showcasePublic !== 1 ||
    row.deletedAt !== null ||
    row.pausedAt !== null ||
    !PUBLIC_ACTIVE_STATES.includes(row.caseState)
  ) {
    throw new NotFoundError("Photo not found");
  }

  const variants = JSON.parse(row.photo.variants) as {
    webp: { fileKey: string; wrappedDekHex: string };
  };
  const bytes = readAndDecryptFile(
    variants.webp.fileKey,
    Buffer.from(variants.webp.wrappedDekHex, "hex"),
    options.filesDir,
  );
  return { bytes, contentType: "image/webp" };
}

export function submitEventEnquiry(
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
    db?: AppDb;
  },
): { id: string } {
  if (!input.consentAccepted) {
    throw new ValidationError("Please accept the privacy notice before submitting.");
  }
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const env = getEnv();
  const phoneE164 = normalizePhoneIN(input.phone);
  const ipHash =
    principal.kind === "anonymous" || principal.kind === "member" || principal.kind === "staff"
      ? principal.ipHash ?? hmacKeyedHash(env.HMAC_PEPPER, "unknown")
      : hmacKeyedHash(env.HMAC_PEPPER, "system");

  consumeDurableRateLimit(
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

  db.transaction((tx) => {
    tx.insert(eventEnquiries)
      .values({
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
        createdAt: now,
        updatedAt: now,
        ipHash,
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "event_enquiry.submit",
      entityType: "event_enquiry",
      entityId: id,
      outcome: "success",
      metadata: { eventType: cleanEventType },
    });
  });

  return { id };
}
