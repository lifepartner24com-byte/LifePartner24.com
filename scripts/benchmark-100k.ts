import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openEncryptedDatabase } from "../src/server/db/client";
import { runMigrations } from "../src/server/db/migrate";

interface PlanCheck {
  name: string;
  sql: string;
  params: unknown[];
}

function main(): void {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lp24-bench-100k-"));
  const dbPath = path.join(tmpDir, "bench100k.db");
  const keyHex = "ab".repeat(32);

  // Supply ephemeral process env for standalone CLI execution
  process.env.DB_PATH = dbPath;
  process.env.FILES_DIR = path.join(tmpDir, "files");
  process.env.BACKUP_DIR = path.join(tmpDir, "backups");
  process.env.DB_KEY = keyHex;
  process.env.FIELD_KEYS = `1:${"cd".repeat(32)}`;
  process.env.FILE_KEK = "ef".repeat(32);
  process.env.HMAC_PEPPER = "12".repeat(32);
  process.env.OTP_HMAC_KEY = "34".repeat(32);
  process.env.URL_SIGNING_KEY = "56".repeat(32);
  process.env.BACKUP_KEY = "78".repeat(32);

  try {
    const conn = openEncryptedDatabase({ dbPath, dbKey: keyHex });
    runMigrations(conn);
    const { sqlite } = conn;

    const TOTAL_PROFILES = 100_000;
    const now = Date.now();
    const tSeedStart = performance.now();

    const insertAccount = sqlite.prepare(
      `INSERT INTO accounts (id, phone_hash, phone_enc, phone_last4, preferred_language, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'en', 'active', ?, ?)`,
    );
    const insertProfile = sqlite.prepare(
      `INSERT INTO profiles (id, account_id, relationship, subject_name, gender, dob_enc, birth_ym, marital_status, religion_id, caste_id, state_id, city_id, is_matchable, dup_key_hash, created_at, updated_at)
       VALUES (?, ?, 'self', ?, ?, ?, ?, 'never_married', ?, ?, 'st_ts', 'city_hyd', ?, ?, ?, ?)`,
    );
    const insertCase = sqlite.prepare(
      `INSERT INTO cases (id, ref_code, profile_id, account_id, state, assigned_desk_id, next_callback_at, sla_due_at, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 1, ?, ?)`,
    );

    const dummyBlob = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    let targetPhoneHash = Buffer.alloc(32);

    const seedTx = sqlite.transaction(() => {
      for (let i = 0; i < TOTAL_PROFILES; i += 1) {
        const acctId = `a_${i}`;
        const profId = `p_${i}`;
        const caseId = `c_${i}`;
        const phoneHash = crypto.createHash("sha256").update(`+919000${String(i).padStart(6, "0")}`).digest();
        if (i === 50_000) targetPhoneHash = phoneHash;

        const dupHash = Buffer.alloc(32);
        dupHash.writeUInt32BE(i, 0);

        const gender = i % 2 === 0 ? "female" : "male";
        const religionId = i % 5 === 0 ? "rel_christian" : "rel_hindu";
        const casteId = religionId === "rel_hindu" ? "caste_reddy" : null;
        const birthYm = 199500 + ((i % 12) + 1);
        const isMatchable = i % 3 === 0 ? 1 : 0;
        const caseState = i % 4 === 0 ? "DeskCallPending" : i % 3 === 0 ? "Active" : "Submitted";
        const nextCb = caseState === "DeskCallPending" ? now + (i % 1000) : null;

        insertAccount.run(acctId, phoneHash, dummyBlob, String(i % 10000).padStart(4, "0"), now, now);
        insertProfile.run(
          profId,
          acctId,
          `Member ${i}`,
          gender,
          dummyBlob,
          birthYm,
          religionId,
          casteId,
          isMatchable,
          dupHash,
          now + i,
          now + i,
        );
        insertCase.run(
          caseId,
          `LP-${String(i).padStart(6, "0")}`,
          profId,
          acctId,
          caseState,
          nextCb,
          now + 14400000,
          now + i,
          now + i,
        );
      }
    });

    seedTx();
    const seedMs = Math.round(performance.now() - tSeedStart);

    const checks: PlanCheck[] = [
      {
        name: "Account lookup by phone_hash (ux_accounts_phone)",
        sql: "SELECT id, phone_last4 FROM accounts WHERE phone_hash = ? LIMIT 1",
        params: [targetPhoneHash],
      },
      {
        name: "Desk new cases queue (ix_cases_queue_new)",
        sql: `SELECT c.id, c.ref_code, c.state, p.subject_name
              FROM cases c
              JOIN profiles p ON p.id = c.profile_id
              WHERE c.state IN ('Submitted','DeskCallPending') AND c.assigned_desk_id IS NULL
              ORDER BY c.created_at, c.id LIMIT 30`,
        params: [],
      },
      {
        name: "Desk callbacks queue (ix_cases_callbacks)",
        sql: `SELECT c.id, c.ref_code, c.next_callback_at
              FROM cases c
              WHERE c.state IN ('DeskCallPending','Called') AND c.next_callback_at IS NOT NULL
              ORDER BY c.next_callback_at, c.id LIMIT 30`,
        params: [],
      },
      {
        name: "Deterministic matching hard filter (ix_profiles_match)",
        sql: `SELECT p.id, p.birth_ym, p.height_cm, p.caste_id
              FROM profiles p
              WHERE p.is_matchable = 1
                AND p.gender = 'male'
                AND p.religion_id = 'rel_hindu'
                AND p.marital_status = 'never_married'
                AND p.birth_ym BETWEEN 199001 AND 200012
              LIMIT 200`,
        params: [],
      },
      {
        name: "Case ref_code lookup (ux_cases_ref)",
        sql: "SELECT id, state FROM cases WHERE ref_code = ?",
        params: ["LP-050000"],
      },
      {
        name: "Consent register lookup (ix_consents_lookup)",
        sql: `SELECT id, status FROM consent_records
              WHERE profile_id = ? AND consent_type = 'listing' AND scope_ref = ''
              ORDER BY created_at DESC LIMIT 1`,
        params: ["p_50000"],
      },
    ];

    console.log(`SEEDED=${TOTAL_PROFILES} profiles+accounts+cases in ${seedMs}ms`);
    let hasBadScan = false;

    for (const c of checks) {
      const planRows = sqlite.prepare(`EXPLAIN QUERY PLAN ${c.sql}`).all(...c.params) as Array<{
        detail: string;
      }>;
      const details = planRows.map((r) => r.detail);
      const t0 = performance.now();
      for (let r = 0; r < 10; r += 1) {
        sqlite.prepare(c.sql).all(...c.params);
      }
      const avgMs = ((performance.now() - t0) / 10).toFixed(3);
      const tableScan = details.some(
        (d) => /\bSCAN\b/i.test(d) && !/\bUSING (?:COVERING )?INDEX\b/i.test(d),
      );
      if (tableScan) hasBadScan = true;
      console.log(`CHECK=${c.name} | AVG_MS=${avgMs} | PLANS=${JSON.stringify(details)}`);
    }

    conn.close();
    if (hasBadScan) {
      console.error("ERROR: Detected unindexed SCAN on hot-path query!");
      process.exit(1);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
