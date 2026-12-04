import { and, asc, desc, eq } from "drizzle-orm";
import { getEnv } from "@/server/config/env";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  contactMessages,
  contentPages,
  eventEnquiries,
  faqItems,
  lookupItems,
  plans,
  successStories,
} from "@/server/db/schema";
import { sharedCache } from "@/server/services/cache";
import {
  encryptField,
  generateId,
  hmacKeyedHash,
  normalizePhoneIN,
} from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { consumeDurableRateLimit } from "./rateLimit";
import { ValidationError, type Principal } from "./types";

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

  const db = options.db ?? getDbConnection().db;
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
