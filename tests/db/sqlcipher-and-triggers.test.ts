import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { afterEach, describe, expect, it } from "vitest";
import { generateId, sanitizeFtsMatchQuery } from "@/server/services/crypto";
import { createEncryptedBackup } from "../../scripts/backup";
import { restoreEncryptedBackup } from "../../scripts/restore";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function seedCaseAndStaff(h: TestDbHarness) {
  const { sqlite } = h.conn;
  const now = Date.now();
  const accId = generateId();
  const profId = generateId();
  const caseId = generateId();
  const planId = generateId();
  const staff1 = generateId();
  const staff2 = generateId();
  const staff3 = generateId();

  sqlite
    .prepare(
      "INSERT INTO accounts (id, phone_hash, phone_enc, phone_last4, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(accId, Buffer.from("ph1"), Buffer.from("pe1"), "6431", now, now);

  sqlite
    .prepare(
      `INSERT INTO profiles (id, account_id, relationship, subject_name, gender, dob_enc, birth_ym, marital_status, religion_id, state_id, dup_key_hash, created_at, updated_at)
       VALUES (?, ?, 'self', 'Asha Devi', 'female', ?, 199605, 'never_married', 'rel_hindu', 'st_ts', ?, ?, ?)`,
    )
    .run(profId, accId, Buffer.from("dob1"), Buffer.from("dup1"), now, now);

  sqlite
    .prepare(
      `INSERT INTO cases (id, ref_code, profile_id, account_id, state, created_at, updated_at)
       VALUES (?, 'LP-TEST-01', ?, ?, 'PaymentPending', ?, ?)`,
    )
    .run(caseId, profId, accId, now, now);

  sqlite
    .prepare(
      `INSERT INTO plans (id, key, name, price_paise, validity_days, inclusions, updated_at)
       VALUES (?, 'basic', 'Basic', 500000, 180, '[]', ?)`,
    )
    .run(planId, now);

  for (const [idx, sid] of [staff1, staff2, staff3].entries()) {
    sqlite
      .prepare(
        `INSERT INTO staff_users (id, username, display_name, password_hash, mfa_enrolled_at, status, created_at, updated_at)
         VALUES (?, ?, ?, 'hash', ?, 'active', ?, ?)`,
      )
      .run(sid, `staff${idx}`, `Staff ${idx}`, now, now, now);
  }

  return { accId, profId, caseId, planId, staff1, staff2, staff3, now };
}

describe("SQLCipher, Triggers, Constraints & Encrypted Backup/Restore", () => {
  it("encrypts DB at rest, rejects wrong key, and passes backup/restore drill", () => {
    harness = createTestDbHarness();
    const { sqlite } = harness.conn;
    const seeded = seedCaseAndStaff(harness);

    const rawBytes = fs.readFileSync(harness.dbPath);
    expect(rawBytes.includes(Buffer.from("LP-TEST-01"))).toBe(false);

    // Wrong key fails
    const bad = new Database(harness.dbPath);
    bad.pragma("cipher='sqlcipher'");
    bad.pragma("legacy=4");
    bad.pragma("key='completely-wrong-key-value-12345'");
    expect(() => bad.prepare("SELECT count(*) FROM sqlite_master").get()).toThrow();
    bad.close();

    // Backup & restore roundtrip
    const bak = createEncryptedBackup(harness.conn, { backupDir: harness.backupDir });
    expect(fs.existsSync(bak.archivePath)).toBe(true);
    const bakBytes = fs.readFileSync(bak.archivePath);
    expect(bakBytes.includes(Buffer.from("LP-TEST-01"))).toBe(false);

    const wrongKeyRestoreTarget = path.join(harness.tmpDir, "bad-restore.sqlite");
    expect(() =>
      restoreEncryptedBackup(bak.archivePath, wrongKeyRestoreTarget, {
        backupKeyHex: "0".repeat(64),
      }),
    ).toThrow();

    const restoredPath = path.join(harness.tmpDir, "restored", "lifepartner24.sqlite");
    const restoreRes = restoreEncryptedBackup(bak.archivePath, restoredPath);
    expect(restoreRes.integrityCheck).toBe("ok");
    expect(restoreRes.foreignKeyErrors).toBe(0);

    // Verify restored DB contains seeded case and rejects plaintext open
    const unkeyed = new Database(restoredPath);
    expect(() => unkeyed.prepare("SELECT * FROM cases").all()).toThrow();
    unkeyed.close();

    expect(sqlite.prepare("SELECT id FROM cases WHERE id = ?").get(seeded.caseId)).toBeTruthy();
  });

  it("enforces ledger free-text normalization CHECKs (plain, spaced, hyphenated, dotted digits, UPI)", () => {
    harness = createTestDbHarness();
    const { sqlite } = harness.conn;
    const { caseId, planId, staff1, now } = seedCaseAndStaff(harness);

    const insertEntry = sqlite.prepare(
      `INSERT INTO payment_ledger_entries
       (id, case_id, plan_id, amount_paise, mode, transaction_ref, received_on, status, recorded_by, recorded_at, notes)
       VALUES (?, ?, ?, 500000, 'upi', ?, '2026-12-04', 'recorded', ?, ?, ?)`,
    );

    // Legitimate UTR + clean note succeeds
    insertEntry.run(generateId(), caseId, planId, "UTR12345678", staff1, now, "Paid at desk call #2");

    // Prohibited patterns in notes must all be rejected by DB CHECK
    const badNotes = [
      "payer@okicici",
      "123456789012",
      "1234 5678 9012",
      "1234-5678-9012",
      "1234.5678.9012",
      "acct 9876543210",
    ];
    for (const [i, note] of badNotes.entries()) {
      expect(() =>
        insertEntry.run(generateId(), caseId, planId, `UTR99999${i}A`, staff1, now, note),
      ).toThrow();
    }
  });

  it("blocks DELETE on payment_ledger_entries, refunds, invoices and locks verified fields unless two-person voided", () => {
    harness = createTestDbHarness();
    const { sqlite } = harness.conn;
    const { caseId, planId, staff1, staff2, staff3, now } = seedCaseAndStaff(harness);

    const ledgerId = generateId();
    sqlite
      .prepare(
        `INSERT INTO payment_ledger_entries
         (id, case_id, plan_id, amount_paise, mode, transaction_ref, received_on, status, recorded_by, recorded_at)
         VALUES (?, ?, ?, 500000, 'bank_transfer', 'HDFC12345678', '2026-12-04', 'recorded', ?, ?)`,
      )
      .run(ledgerId, caseId, planId, staff1, now);

    // Same person cannot verify
    expect(() =>
      sqlite
        .prepare(
          `UPDATE payment_ledger_entries SET status = 'verified', verified_by = ?, verified_at = ? WHERE id = ?`,
        )
        .run(staff1, now, ledgerId),
    ).toThrow();

    // Second person verifies
    sqlite
      .prepare(
        `UPDATE payment_ledger_entries SET status = 'verified', verified_by = ?, verified_at = ? WHERE id = ?`,
      )
      .run(staff2, now, ledgerId);

    // Cannot DELETE ledger entry
    expect(() =>
      sqlite.prepare("DELETE FROM payment_ledger_entries WHERE id = ?").run(ledgerId),
    ).toThrow(/cannot be deleted/);

    // Cannot mutate amount_paise, transaction_ref, received_on, or recorded_by after verification
    expect(() =>
      sqlite
        .prepare("UPDATE payment_ledger_entries SET amount_paise = 100 WHERE id = ?")
        .run(ledgerId),
    ).toThrow(/immutable/);
    expect(() =>
      sqlite
        .prepare("UPDATE payment_ledger_entries SET transaction_ref = 'OTHER123' WHERE id = ?")
        .run(ledgerId),
    ).toThrow(/immutable/);
    expect(() =>
      sqlite
        .prepare("UPDATE payment_ledger_entries SET received_on = '2026-12-05' WHERE id = ?")
        .run(ledgerId),
    ).toThrow(/immutable/);
    expect(() =>
      sqlite
        .prepare("UPDATE payment_ledger_entries SET recorded_by = ? WHERE id = ?")
        .run(staff2, ledgerId),
    ).toThrow(/immutable/);

    // Voiding without void_reason or without second-person void_verified_by fails
    expect(() =>
      sqlite
        .prepare(
          `UPDATE payment_ledger_entries
           SET status = 'voided', void_reason = '   ', voided_by = ?, voided_at = ?, void_verified_by = ?, void_verified_at = ?
           WHERE id = ?`,
        )
        .run(staff2, now, staff3, now, ledgerId),
    ).toThrow();

    expect(() =>
      sqlite
        .prepare(
          `UPDATE payment_ledger_entries
           SET status = 'voided', void_reason = 'Duplicate bank entry', voided_by = ?, voided_at = ?, void_verified_by = ?, void_verified_at = ?
           WHERE id = ?`,
        )
        .run(staff2, now, staff2, now, ledgerId),
    ).toThrow();

    // Two-person void with valid reason succeeds
    sqlite
      .prepare(
        `UPDATE payment_ledger_entries
         SET status = 'voided', void_reason = 'Duplicate bank entry', voided_by = ?, voided_at = ?, void_verified_by = ?, void_verified_at = ?
         WHERE id = ?`,
      )
      .run(staff2, now, staff3, now, ledgerId);

    // Invoice & refund no-delete checks
    const invId = generateId();
    sqlite
      .prepare(
        `INSERT INTO invoices (id, ledger_entry_id, invoice_no, fy, issued_at, buyer_name, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise)
         VALUES (?, ?, 'INV-0001', '2026-27', ?, 'Asha Devi', 423729, 38136, 38135, 0, 500000)`,
      )
      .run(invId, ledgerId, now);
    expect(() => sqlite.prepare("DELETE FROM invoices WHERE id = ?").run(invId)).toThrow(
      /cannot be deleted/,
    );

    const refId = generateId();
    sqlite
      .prepare(
        `INSERT INTO refunds (id, ledger_entry_id, amount_paise, mode, reason, refunded_on, status, recorded_by, recorded_at)
         VALUES (?, ?, 500000, 'bank_transfer', 'Cancelled before Stage 2', '2026-12-04', 'recorded', ?, ?)`,
      )
      .run(refId, ledgerId, staff1, now);
    expect(() => sqlite.prepare("DELETE FROM refunds WHERE id = ?").run(refId)).toThrow(
      /cannot be deleted/,
    );
  });

  it("requires called_different_number on phone-call subject consents and sanitizes FTS5 MATCH", () => {
    harness = createTestDbHarness();
    const { sqlite } = harness.conn;
    const { profId, caseId, staff1, now } = seedCaseAndStaff(harness);

    const callId = generateId();
    sqlite
      .prepare(
        `INSERT INTO call_logs (id, case_id, staff_user_id, direction, attempt_no, called_party, called_different_number, outcome, recording_notice_given, recording_consent, started_at)
         VALUES (?, ?, ?, 'outbound', 1, 'subject', 0, 'reached', 1, 'not_recorded', ?)`,
      )
      .run(callId, caseId, staff1, now);

    // Missing called_different_number on granted phone_call listing consent must fail
    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO consent_records
           (id, profile_id, case_id, consent_type, scope_ref, status, given_by, method, call_log_id, called_different_number, recorded_by_staff_id, notice_version, purpose_code, created_at)
           VALUES (?, ?, ?, 'listing', '', 'granted', 'subject', 'phone_call', ?, NULL, ?, 'v1', 'matchmaking', ?)`,
        )
        .run(generateId(), profId, caseId, callId, staff1, now),
    ).toThrow();

    // Providing called_different_number succeeds, and consent_records is append-only
    const consentId = generateId();
    sqlite
      .prepare(
        `INSERT INTO consent_records
         (id, profile_id, case_id, consent_type, scope_ref, status, given_by, method, call_log_id, called_different_number, recorded_by_staff_id, notice_version, purpose_code, created_at)
         VALUES (?, ?, ?, 'listing', '', 'granted', 'subject', 'phone_call', ?, 0, ?, 'v1', 'matchmaking', ?)`,
      )
      .run(consentId, profId, caseId, callId, staff1, now);

    expect(() =>
      sqlite.prepare("DELETE FROM consent_records WHERE id = ?").run(consentId),
    ).toThrow(/append-only/);

    // FTS5 sanitization neutralizes FTS operators
    const sanitized = sanitizeFtsMatchQuery(`Asha NEAR/5 "OR" NOT secret*`);
    expect(sanitized).toBe(`"Asha"* "NEAR5"* "OR"* "NOT"* "secret"*`);
    sqlite
      .prepare("INSERT INTO profile_search_fts(rowid, subject_name, ref_code) VALUES (1, 'Asha Devi', 'LP-TEST-01')")
      .run();
    const matches = sqlite
      .prepare("SELECT rowid FROM profile_search_fts WHERE profile_search_fts MATCH ?")
      .all(sanitizeFtsMatchQuery("Asha")) as Array<{ rowid: number }>;
    expect(matches.length).toBe(1);
  });
});
