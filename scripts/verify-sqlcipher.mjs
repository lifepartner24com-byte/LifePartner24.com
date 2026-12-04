import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3-multiple-ciphers";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lp24-sqlcipher-"));
const dbPath = path.join(tmpDir, "test-encrypted.db");
const key = "lp24-phase2-sqlcipher-proof-key-32bytes!";
const wrongKey = "wrong-key-must-fail-immediately!";

function openEncrypted(filePath, secret) {
  const db = new Database(filePath);
  db.pragma("cipher='sqlcipher'");
  db.pragma("legacy=4");
  db.pragma(`key='${secret}'`);
  return db;
}

try {
  // 1. Create encrypted DB in WAL mode, check SQLite version, FTS5, and triggers
  const db = openEncrypted(dbPath, key);
  const versionRow = db.prepare("SELECT sqlite_version() AS v").get();
  console.log("SQLite version:", versionRow.v);

  const journalMode = db.pragma("journal_mode = WAL", { simple: true });
  console.log("Journal mode:", journalMode);
  assert.equal(journalMode, "wal");

  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE secrets (
      id TEXT PRIMARY KEY,
      note TEXT NOT NULL
    );
    CREATE TRIGGER trg_secrets_no_delete
    BEFORE DELETE ON secrets
    BEGIN
      SELECT RAISE(ABORT, 'cannot delete');
    END;
    INSERT INTO secrets (id, note) VALUES ('row1', 'lifepartner24-confidential');
  `);

  // Verify trigger blocks DELETE
  assert.throws(() => {
    db.prepare("DELETE FROM secrets WHERE id = 'row1'").run();
  }, /cannot delete/);
  console.log("Trigger protection (BEFORE DELETE): PASS");

  // Verify FTS5 + contentless_delete=1
  db.exec(`
    CREATE VIRTUAL TABLE profile_search_fts USING fts5(
      subject_name,
      ref_code,
      content='',
      contentless_delete=1,
      tokenize='unicode61 remove_diacritics 2'
    );
    INSERT INTO profile_search_fts(rowid, subject_name, ref_code)
    VALUES (1, 'Lakshmi Narayana', 'LP-7K3M-Q9');
  `);
  const ftsRow = db
    .prepare("SELECT rowid FROM profile_search_fts WHERE profile_search_fts MATCH '\"Lakshmi\"'")
    .get();
  assert.equal(ftsRow?.rowid, 1);
  db.prepare("DELETE FROM profile_search_fts WHERE rowid = 1").run();
  const ftsAfterDelete = db
    .prepare("SELECT rowid FROM profile_search_fts WHERE profile_search_fts MATCH '\"Lakshmi\"'")
    .get();
  assert.equal(ftsAfterDelete, undefined);
  console.log("FTS5 + contentless_delete=1: PASS");

  const integrity = db.pragma("integrity_check", { simple: true });
  assert.equal(integrity, "ok");
  console.log("PRAGMA integrity_check:", integrity);

  db.close();

  // 2. Verify raw file does not contain plaintext marker
  const rawBytes = fs.readFileSync(dbPath);
  assert.equal(rawBytes.includes(Buffer.from("lifepartner24-confidential")), false);
  console.log("Ciphertext-at-rest check (no plaintext leak on disk): PASS");

  // 3. Verify opening WITHOUT key fails
  const noKeyDb = new Database(dbPath);
  assert.throws(() => {
    noKeyDb.prepare("SELECT count(*) FROM sqlite_master").get();
  });
  noKeyDb.close();
  console.log("Unkeyed open rejection: PASS");

  // 4. Verify opening with WRONG key fails
  const wrongDb = openEncrypted(dbPath, wrongKey);
  assert.throws(() => {
    wrongDb.prepare("SELECT count(*) FROM sqlite_master").get();
  });
  wrongDb.close();
  console.log("Wrong-key open rejection: PASS");

  // 5. Verify re-opening with CORRECT key succeeds
  const verifyDb = openEncrypted(dbPath, key);
  const row = verifyDb.prepare("SELECT note FROM secrets WHERE id = 'row1'").get();
  assert.equal(row?.note, "lifepartner24-confidential");
  verifyDb.close();
  console.log("Correct-key reopen & read: PASS");

  console.log("ALL SQLCIPHER VERIFICATION CHECKS PASSED");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
