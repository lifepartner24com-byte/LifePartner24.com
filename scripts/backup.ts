import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getEnv } from "@/server/config/env";
import { getDbConnection, type DbConnection } from "@/server/db/client";

export interface BackupResult {
  archivePath: string;
  plaintextDbBytes: number;
  sha256Hex: string;
}

/**
 * Creates an encrypted backup archive (.lp24bak) of the SQLCipher-encrypted database.
 * Checkpoints WAL first, then reads the already-SQLCipher-encrypted database file
 * and wraps it in an AES-256-GCM envelope encrypted with BACKUP_KEY (independent of DB_KEY).
 * Zero plaintext DB bytes ever touch disk.
 */
export function createEncryptedBackup(
  conn: DbConnection,
  options: { backupDir?: string; backupKeyHex?: string; now?: number } = {},
): BackupResult {
  const env = getEnv();
  const backupDir = options.backupDir ?? env.BACKUP_DIR;
  const backupKey = Buffer.from(options.backupKeyHex ?? env.BACKUP_KEY, "hex");
  const now = options.now ?? Date.now();
  const dbPath = conn.sqlite.name;

  if (!dbPath || dbPath === ":memory:") {
    throw new Error("Cannot create file backup of an in-memory database");
  }

  fs.mkdirSync(backupDir, { recursive: true });

  // Flush WAL into the SQLCipher-encrypted main DB file
  conn.sqlite.pragma("wal_checkpoint(TRUNCATE)");
  const cipherDbBytes = fs.readFileSync(dbPath);
  const sha256Hex = crypto.createHash("sha256").update(cipherDbBytes).digest("hex");

  const header = Buffer.from(
    JSON.stringify({
      format: "LP24BAK1",
      createdAt: new Date(now).toISOString(),
      sha256: sha256Hex,
      size: cipherDbBytes.length,
    }) + "\n",
    "utf8",
  );
  const payload = Buffer.concat([
    Buffer.alloc(4),
    header,
    cipherDbBytes,
  ]);
  payload.writeUInt32BE(header.length, 0);

  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", backupKey, nonce);
  cipher.setAAD(Buffer.from("LP24BAK1", "utf8"));
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();

  const stamp = new Date(now).toISOString().replace(/[:.]/g, "-");
  const archivePath = path.join(backupDir, `lifepartner24-${stamp}.lp24bak`);
  fs.writeFileSync(archivePath, Buffer.concat([Buffer.from("LP24BAK1"), nonce, encrypted, tag]));

  return {
    archivePath,
    plaintextDbBytes: cipherDbBytes.length,
    sha256Hex,
  };
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const conn = getDbConnection();
  try {
    const res = createEncryptedBackup(conn);
    console.log("Backup created:", res);
  } finally {
    conn.close();
  }
}
