import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { ADMIN_EMAIL } from "@/config/admin";
import { resetEnvCacheForTest } from "@/config/env";
import type { StaffPrincipal } from "@/dal";
import {
  connectMongo,
  setDbConnectionForTest,
  type MongoConnection,
} from "@/db/client";
import { getCollections } from "@/db/collections";
import { runMigrations } from "@/db/migrate";
import { generateId } from "@/services/crypto";

export interface TestDbHarness {
  tmpDir: string;
  filesDir: string;
  backupDir: string;
  dbName: string;
  conn: MongoConnection;
  cleanup: () => Promise<void>;
}

export function initTestEnv(overrides: Partial<NodeJS.ProcessEnv> = {}): {
  tmpDir: string;
  filesDir: string;
  backupDir: string;
  dbName: string;
} {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lp24-test-"));
  const filesDir = path.join(tmpDir, "files");
  const backupDir = path.join(tmpDir, "backups");
  const dbName = `lp24_test_${crypto.randomBytes(6).toString("hex")}`;

  Reflect.set(process.env, "NODE_ENV", "test");
  process.env.APP_HOST = "127.0.0.1";
  process.env.APP_PORT = "4000";
  process.env.PUBLIC_ORIGIN = "https://lifepartner24.com";
  process.env.DESK_ORIGIN = "https://desk.lifepartner24.com";
  process.env.FRONTEND_ORIGIN = "http://127.0.0.1:3000";
  process.env.ALLOW_DEV_HOST_OVERRIDE = "false";
  process.env.INTERNAL_PROXY_SECRET = "test-internal-proxy-secret-32chars!!";
  process.env.MONGODB_URI =
    process.env.LP24_TEST_MONGO_URI ?? "mongodb://127.0.0.1:27017/lifepartner24_test";
  process.env.MONGODB_DB_NAME = dbName;
  process.env.MONGODB_TRANSACTIONS = "true";
  process.env.BACKUP_DIR = backupDir;
  process.env.LOG_DIR = path.join(tmpDir, "logs");
  process.env.FIELD_KEYS =
    "1:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  process.env.FILE_KEK =
    "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
  process.env.HMAC_PEPPER =
    "1111111111111111111111111111111111111111111111111111111111111111";
  process.env.OTP_HMAC_KEY =
    "2222222222222222222222222222222222222222222222222222222222222222";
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
  return { tmpDir, filesDir, backupDir, dbName };
}

export async function createTestDbHarness(
  overrides: Partial<NodeJS.ProcessEnv> = {},
): Promise<TestDbHarness> {
  const dirs = initTestEnv(overrides);
  let ownedReplSet: MongoMemoryReplSet | null = null;
  let uri = process.env.LP24_TEST_MONGO_URI;

  if (!uri) {
    ownedReplSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    uri = ownedReplSet.getUri();
    process.env.MONGODB_URI = uri;
    resetEnvCacheForTest();
  }

  const conn = await connectMongo({ uri, dbName: dirs.dbName });
  setDbConnectionForTest(conn);
  await runMigrations(conn);

  return {
    ...dirs,
    conn,
    cleanup: async () => {
      try {
        await conn.db.dropDatabase();
      } catch {
        // ignore if already dropped
      }
      try {
        await conn.close();
      } catch {
        // already closed
      }
      setDbConnectionForTest(null);
      if (ownedReplSet) {
        await ownedReplSet.stop();
      }
      fs.rmSync(dirs.tmpDir, { recursive: true, force: true });
    },
  };
}

export async function seedSingleAdmin(
  db: MongoConnection["db"],
): Promise<StaffPrincipal> {
  const cols = getCollections(db);
  const existing = await cols.staffUsers.findOne({}, { projection: { id: 1 } });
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
  await cols.staffUsers.insertOne({
    _id: id,
    id,
    singletonSlot: 1,
    username: ADMIN_EMAIL,
    displayName: "Lifepartner24 Administrator",
    emailEnc: null,
    passwordHash: "hash",
    mfaSecretEnc: null,
    mfaEnrolledAt: null,
    mfaLastStep: null,
    status: "active",
    failedLogins: 0,
    lockedUntil: null,
    workLocation: "Hyderabad Desk",
    createdBy: null,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  });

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
