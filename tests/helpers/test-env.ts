import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { resetEnvCacheForTest } from "@/server/config/env";
import type { StaffPrincipal } from "@/server/dal";
import {
  openEncryptedDatabase,
  resetDbSingletonForTest,
  type DbConnection,
} from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import { staffUsers } from "@/server/db/schema";
import { generateId } from "@/server/services/crypto";

export interface TestDbHarness {
  tmpDir: string;
  dbPath: string;
  filesDir: string;
  backupDir: string;
  conn: DbConnection;
  cleanup: () => void;
}

export function initTestEnv(overrides: Partial<NodeJS.ProcessEnv> = {}): {
  tmpDir: string;
  dbPath: string;
  filesDir: string;
  backupDir: string;
} {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lp24-test-"));
  const dbPath = path.join(tmpDir, "db", "test.sqlite");
  const filesDir = path.join(tmpDir, "files");
  const backupDir = path.join(tmpDir, "backups");

  Reflect.set(process.env, "NODE_ENV", "test");
  process.env.APP_HOST = "127.0.0.1";
  process.env.APP_PORT = "3000";
  process.env.PUBLIC_ORIGIN = "https://lifepartner24.com";
  process.env.ALLOW_DEV_HOST_OVERRIDE = "false";
  process.env.DB_PATH = dbPath;
  process.env.FILES_DIR = filesDir;
  process.env.BACKUP_DIR = backupDir;
  process.env.DB_KEY = "test-db-key-must-be-at-least-32-chars-long!";
  process.env.FIELD_KEYS =
    "1:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  process.env.FILE_KEK =
    "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
  process.env.HMAC_PEPPER =
    "1111111111111111111111111111111111111111111111111111111111111111";
  process.env.URL_SIGNING_KEY =
    "3333333333333333333333333333333333333333333333333333333333333333";
  process.env.BACKUP_KEY =
    "4444444444444444444444444444444444444444444444444444444444444444";
  process.env.EMAIL_PROVIDER = "console";
  process.env.EMAIL_FROM = "noreply@lifepartner24.com";
  process.env.ENABLE_AI_BIO_HELPER = "false";

  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }

  resetEnvCacheForTest();
  resetDbSingletonForTest();
  return { tmpDir, dbPath, filesDir, backupDir };
}

export function createTestDbHarness(
  overrides: Partial<NodeJS.ProcessEnv> = {},
): TestDbHarness {
  const dirs = initTestEnv(overrides);
  const conn = openEncryptedDatabase({ dbPath: dirs.dbPath });
  runMigrations(conn);

  return {
    ...dirs,
    conn,
    cleanup: () => {
      try {
        conn.close();
      } catch {
        // already closed
      }
      resetDbSingletonForTest();
      fs.rmSync(dirs.tmpDir, { recursive: true, force: true });
    },
  };
}

export function seedSingleAdmin(db: DbConnection["db"]): StaffPrincipal {
  const existing = db.select({ id: staffUsers.id }).from(staffUsers).get();
  if (existing) {
    return {
      kind: "staff",
      staffId: existing.id,
      displayName: "Lifepartner24 Administrator",
      roles: ["admin"],
      sessionId: `ss_${existing.id}`,
      mfa: false,
      accessJwtSub: "local-admin",
      requestId: generateId(),
    };
  }
  const id = generateId();
  const now = Date.now();
  db.insert(staffUsers)
    .values({
      id,
      username: ADMIN_EMAIL,
      displayName: "Lifepartner24 Administrator",
      passwordHash: "hash",
      mfaEnrolledAt: null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return {
    kind: "staff",
    staffId: id,
    displayName: "Lifepartner24 Administrator",
    roles: ["admin"],
    sessionId: `ss_${id}`,
    mfa: false,
    accessJwtSub: "local-admin",
    requestId: generateId(),
  };
}
