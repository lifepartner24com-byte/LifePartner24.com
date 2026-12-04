import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDbConnection, openEncryptedDatabase, type DbConnection } from "./client";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(currentDir, "migrations");

const DEFAULT_ROLES: Array<{ id: string; key: string; name: string }> = [
  { id: "role_registration_desk", key: "registration_desk", name: "Registration Desk" },
  { id: "role_matchmaker", key: "matchmaker", name: "Matchmaker" },
  { id: "role_accounts", key: "accounts", name: "Accounts" },
  { id: "role_admin", key: "admin", name: "Admin" },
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
  {
    key: "sla.first_call_hours",
    value: JSON.stringify(4),
  },
  {
    key: "intro_parallel_cap",
    value: JSON.stringify(1),
  },
  {
    key: "photo_min_count",
    value: JSON.stringify(2),
  },
  {
    key: "photo_max_count",
    value: JSON.stringify(6),
  },
];

// Starter lookup items marked for owner review (OI-19)
const STARTER_LOOKUPS: Array<{
  id: string;
  listKey: string;
  parentId: string | null;
  labelEn: string;
  rank: number;
}> = [
  { id: "rel_hindu", listKey: "religion", parentId: null, labelEn: "Hindu", rank: 1 },
  { id: "rel_christian", listKey: "religion", parentId: null, labelEn: "Christian", rank: 2 },
  { id: "caste_reddy", listKey: "caste", parentId: "rel_hindu", labelEn: "Reddy", rank: 1 },
  { id: "caste_kamma", listKey: "caste", parentId: "rel_hindu", labelEn: "Kamma", rank: 2 },
  { id: "caste_kapu", listKey: "caste", parentId: "rel_hindu", labelEn: "Kapu", rank: 3 },
  { id: "caste_brahmin", listKey: "caste", parentId: "rel_hindu", labelEn: "Brahmin", rank: 4 },
  { id: "caste_vyshya", listKey: "caste", parentId: "rel_hindu", labelEn: "Arya Vysya", rank: 5 },
  { id: "caste_padmashali", listKey: "caste", parentId: "rel_hindu", labelEn: "Padmashali", rank: 6 },
  { id: "caste_yadav", listKey: "caste", parentId: "rel_hindu", labelEn: "Yadav", rank: 7 },
  { id: "caste_other_hindu", listKey: "caste", parentId: "rel_hindu", labelEn: "Other Hindu Caste (please specify)", rank: 99 },
  { id: "den_rc", listKey: "denomination", parentId: "rel_christian", labelEn: "Roman Catholic", rank: 1 },
  { id: "den_csi", listKey: "denomination", parentId: "rel_christian", labelEn: "CSI (Church of South India)", rank: 2 },
  { id: "den_baptist", listKey: "denomination", parentId: "rel_christian", labelEn: "Baptist", rank: 3 },
  { id: "den_pentecostal", listKey: "denomination", parentId: "rel_christian", labelEn: "Pentecostal", rank: 4 },
  { id: "den_lutheran", listKey: "denomination", parentId: "rel_christian", labelEn: "Lutheran", rank: 5 },
  { id: "den_other_chr", listKey: "denomination", parentId: "rel_christian", labelEn: "Other Christian Denomination (please specify)", rank: 99 },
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

// Template-only notifications (PRD §7: only {otp}, {ref}, {sla} variables allowed)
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

export function runMigrations(conn: DbConnection): { applied: string[] } {
  const { sqlite } = conn;
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = sqlite
    .prepare("SELECT id FROM _migrations")
    .all() as Array<{ id: string }>;
  const alreadyApplied = new Set(appliedRows.map((r) => r.id));

  const pending = files.filter((f) => !alreadyApplied.has(f));
  const appliedNow: string[] = [];

  if (pending.length > 0) {
    const dbFile = sqlite.name;
    if (dbFile && dbFile !== ":memory:" && fs.existsSync(dbFile)) {
      const backupCopy = `${dbFile}.pre-migrate.${Date.now()}.bak`;
      fs.copyFileSync(dbFile, backupCopy);
    }

    const applyTx = sqlite.transaction(() => {
      const now = Date.now();
      for (const file of pending) {
        const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
        sqlite.exec(sql);
        sqlite
          .prepare("INSERT INTO _migrations (id, applied_at) VALUES (?, ?)")
          .run(file, now);
        appliedNow.push(file);
      }

      const insertRole = sqlite.prepare(
        "INSERT OR IGNORE INTO roles (id, key, name) VALUES (?, ?, ?)",
      );
      for (const r of DEFAULT_ROLES) {
        insertRole.run(r.id, r.key, r.name);
      }

      const insertSetting = sqlite.prepare(
        "INSERT OR IGNORE INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, NULL, ?)",
      );
      for (const s of DEFAULT_SETTINGS) {
        insertSetting.run(s.key, s.value, now);
      }

      if (files.includes("0001_phase3a.sql")) {
        const insertLookup = sqlite.prepare(
          "INSERT OR IGNORE INTO lookup_items (id, list_key, parent_id, label_en, rank, active, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
        );
        for (const l of STARTER_LOOKUPS) {
          insertLookup.run(l.id, l.listKey, l.parentId, l.labelEn, l.rank, now);
        }

        const insertTpl = sqlite.prepare(
          "INSERT OR IGNORE INTO notification_templates (id, key, channel, body, allowed_vars, version, active) VALUES (?, ?, ?, ?, ?, 1, 1)",
        );
        for (const tpl of NOTIFICATION_TEMPLATES) {
          insertTpl.run(tpl.id, tpl.key, tpl.channel, tpl.body, tpl.allowedVars);
        }
      }
    });

    applyTx();
  }

  return { applied: appliedNow };
}

// Allow CLI execution via `npm run db:migrate`
const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const conn = getDbConnection();
  try {
    const res = runMigrations(conn);
    console.log("Migrations applied:", res.applied);
  } finally {
    conn.close();
  }
}

export { openEncryptedDatabase };
