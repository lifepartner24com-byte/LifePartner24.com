import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDbConnection, type MongoConnection } from "./client";
import { getCollections } from "./collections";
import { COMMUNITY_LOOKUPS, ensureCommunityLookups } from "./communityLookups";
import { ensureIndexes } from "./indexes";

const DEFAULT_ROLES: Array<{ id: string; key: string; name: string }> = [
  { id: "role_admin", key: "admin", name: "Administrator" },
];

const DEFAULT_SETTINGS: Array<{ key: string; value: string }> = [
  { key: "min_age_female", value: JSON.stringify(18) },
  { key: "min_age_male", value: JSON.stringify(21) },
  { key: "max_call_attempts", value: JSON.stringify(5) },
  {
    key: "office_hours",
    value: JSON.stringify({
      timezone: "Asia/Kolkata",
      startHour: 9,
      startMinute: 30,
      endHour: 19,
      endMinute: 0,
      days: [1, 2, 3, 4, 5, 6],
    }),
  },
  { key: "sla.first_call_hours", value: JSON.stringify(4) },
  { key: "intro_parallel_cap", value: JSON.stringify(1) },
  { key: "photo_min_count", value: JSON.stringify(1) },
  { key: "photo_max_count", value: JSON.stringify(6) },
];

const STARTER_LOOKUPS: Array<{
  id: string;
  listKey: string;
  parentId: string | null;
  labelEn: string;
  rank: number;
}> = [
  ...COMMUNITY_LOOKUPS,
  { id: "edu_highschool", listKey: "education_level", parentId: null, labelEn: "High School / Intermediate", rank: 1 },
  { id: "edu_diploma", listKey: "education_level", parentId: null, labelEn: "Diploma", rank: 2 },
  { id: "edu_bachelors", listKey: "education_level", parentId: null, labelEn: "Bachelor's Degree", rank: 3 },
  { id: "edu_masters", listKey: "education_level", parentId: null, labelEn: "Master's Degree", rank: 4 },
  { id: "edu_doctorate", listKey: "education_level", parentId: null, labelEn: "Doctorate / Professional", rank: 5 },
  { id: "occ_software", listKey: "occupation", parentId: null, labelEn: "Software / IT", rank: 1 },
  { id: "occ_doctor", listKey: "occupation", parentId: null, labelEn: "Doctor / Healthcare", rank: 2 },
  { id: "occ_govt", listKey: "occupation", parentId: null, labelEn: "Government / PSU", rank: 3 },
  { id: "occ_business", listKey: "occupation", parentId: null, labelEn: "Business / Self-Employed", rank: 4 },
  { id: "occ_finance", listKey: "occupation", parentId: null, labelEn: "Finance / Banking", rank: 5 },
  { id: "occ_teaching", listKey: "occupation", parentId: null, labelEn: "Education / Teaching", rank: 6 },
  { id: "occ_other", listKey: "occupation", parentId: null, labelEn: "Other", rank: 99 },
  { id: "st_ts", listKey: "state", parentId: null, labelEn: "Telangana", rank: 1 },
  { id: "st_ap", listKey: "state", parentId: null, labelEn: "Andhra Pradesh", rank: 2 },
  { id: "st_ka", listKey: "state", parentId: null, labelEn: "Karnataka", rank: 3 },
  { id: "city_hyd", listKey: "city", parentId: "st_ts", labelEn: "Hyderabad", rank: 1 },
  { id: "city_wgl", listKey: "city", parentId: "st_ts", labelEn: "Warangal", rank: 2 },
  { id: "city_vja", listKey: "city", parentId: "st_ap", labelEn: "Vijayawada", rank: 1 },
  { id: "city_vskp", listKey: "city", parentId: "st_ap", labelEn: "Visakhapatnam", rank: 2 },
  { id: "city_blr", listKey: "city", parentId: "st_ka", labelEn: "Bengaluru", rank: 1 },
  { id: "lang_te", listKey: "mother_tongue", parentId: null, labelEn: "Telugu", rank: 1 },
  { id: "lang_hi", listKey: "mother_tongue", parentId: null, labelEn: "Hindi", rank: 2 },
  { id: "lang_ta", listKey: "mother_tongue", parentId: null, labelEn: "Tamil", rank: 3 },
  { id: "lang_kn", listKey: "mother_tongue", parentId: null, labelEn: "Kannada", rank: 4 },
  { id: "lang_en", listKey: "mother_tongue", parentId: null, labelEn: "English", rank: 5 },
];

const NOTIFICATION_TEMPLATES: Array<{
  id: string;
  key: string;
  channel: string;
  body: string;
  allowedVars: string;
}> = [
  {
    id: "tpl_request_received_inapp",
    key: "request_received",
    channel: "in_app",
    body: "Lifepartner24: we received your request {ref}. Our registration desk will call you within {sla}.",
    allowedVars: JSON.stringify(["ref", "sla"]),
  },
  {
    id: "tpl_missed_call_inapp",
    key: "missed_call",
    channel: "in_app",
    body: "Lifepartner24: we tried to call you about {ref}. Our registration desk will try again, or request a call-back by logging in.",
    allowedVars: JSON.stringify(["ref"]),
  },
  {
    id: "tpl_stage2_open_inapp",
    key: "stage2_open",
    channel: "in_app",
    body: "Lifepartner24: the next step for {ref} is ready. Please log in to continue.",
    allowedVars: JSON.stringify(["ref"]),
  },
  {
    id: "tpl_changes_requested_inapp",
    key: "changes_requested",
    channel: "in_app",
    body: "Lifepartner24: our registration desk will call you about {ref}.",
    allowedVars: JSON.stringify(["ref"]),
  },
  {
    id: "tpl_profile_active_inapp",
    key: "profile_active",
    channel: "in_app",
    body: "Lifepartner24: {ref} is now active.",
    allowedVars: JSON.stringify(["ref"]),
  },
  {
    id: "tpl_new_suggestion_inapp",
    key: "new_suggestion",
    channel: "in_app",
    body: "Lifepartner24: there is an update for {ref}. Please log in.",
    allowedVars: JSON.stringify(["ref"]),
  },
  {
    id: "tpl_desk_will_call_inapp",
    key: "desk_will_call",
    channel: "in_app",
    body: "Lifepartner24: our registration desk will call you regarding {ref}.",
    allowedVars: JSON.stringify(["ref"]),
  },
  {
    id: "tpl_case_closed_inapp",
    key: "case_closed",
    channel: "in_app",
    body: "Lifepartner24: your case {ref} has been closed.",
    allowedVars: JSON.stringify(["ref"]),
  },
];

export async function runMigrations(conn: MongoConnection): Promise<{ applied: string[] }> {
  const { db } = conn;
  await ensureIndexes(db);

  const cols = getCollections(db);
  const now = Date.now();
  const migrationId = "0001_mongodb_baseline";
  const applied: string[] = [];

  const existing = await cols.migrations.findOne({ id: migrationId });
  if (!existing) {
    for (const r of DEFAULT_ROLES) {
      await cols.roles.updateOne(
        { id: r.id },
        { $setOnInsert: { _id: r.id, id: r.id, key: r.key, name: r.name } },
        { upsert: true },
      );
    }

    for (const s of DEFAULT_SETTINGS) {
      await cols.settings.updateOne(
        { key: s.key },
        {
          $setOnInsert: {
            _id: s.key,
            key: s.key,
            value: s.value,
            updatedBy: null,
            updatedAt: now,
          },
        },
        { upsert: true },
      );
    }

    for (const l of STARTER_LOOKUPS) {
      await cols.lookupItems.updateOne(
        { id: l.id },
        {
          $setOnInsert: {
            _id: l.id,
            id: l.id,
            listKey: l.listKey,
            parentId: l.parentId,
            labelEn: l.labelEn,
            labelTe: null,
            labelHi: null,
            rank: l.rank,
            active: 1,
            updatedAt: now,
          },
        },
        { upsert: true },
      );
    }

    for (const tpl of NOTIFICATION_TEMPLATES) {
      await cols.notificationTemplates.updateOne(
        { id: tpl.id },
        {
          $setOnInsert: {
            _id: tpl.id,
            id: tpl.id,
            key: tpl.key,
            channel: tpl.channel,
            dltTemplateId: null,
            body: tpl.body,
            allowedVars: tpl.allowedVars,
            version: 1,
            active: 1,
          },
        },
        { upsert: true },
      );
    }

    await cols.migrations.insertOne({
      _id: migrationId,
      id: migrationId,
      appliedAt: now,
    });
    applied.push(migrationId);
  }

  const minPhotoMigId = "0002_photo_min_count_1";
  if (!(await cols.migrations.findOne({ id: minPhotoMigId }))) {
    await cols.settings.updateOne(
      { key: "photo_min_count" },
      {
        $set: { value: JSON.stringify(1), updatedAt: now },
        $setOnInsert: { _id: "photo_min_count", key: "photo_min_count", updatedBy: null },
      },
      { upsert: true },
    );
    await cols.migrations.insertOne({
      _id: minPhotoMigId,
      id: minPhotoMigId,
      appliedAt: now,
    });
    applied.push(minPhotoMigId);
  }

  await ensureCommunityLookups(db, now);
  return { applied };
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const conn = await getDbConnection();
  try {
    const res = await runMigrations(conn);
    console.log("MongoDB migrations applied:", res.applied);
  } finally {
    await conn.close();
  }
}
