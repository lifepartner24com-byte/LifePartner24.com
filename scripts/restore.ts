import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getEnv } from "@/server/config/env";
import { openEncryptedDatabase } from "@/server/db/client";

export interface RestoreResult {
  restoredDbPath: string;
  integrityCheck: string;
  foreignKeyErrors: number;
  sha256Hex: string;
}

export function restoreEncryptedBackup(
  archivePath: string,
  targetDbPath: string,
  options: { backupKeyHex?: string; dbKey?: string } = {},
): RestoreResult {
  const env = getEnv();
  const backupKey = Buffer.from(options.backupKeyHex ?? env.BACKUP_KEY, "hex");
  const dbKey = options.dbKey ?? env.DB_KEY;

  const raw = fs.readFileSync(archivePath);
  const magic = raw.subarray(0, 8).toString("utf8");
  if (magic !== "LP24BAK1") {
    throw new Error("Invalid backup archive header");
  }

  const nonce = raw.subarray(8, 20);
  const tag = raw.subarray(raw.length - 16);
  const ciphertext = raw.subarray(20, raw.length - 16);

  const decipher = crypto.createDecipheriv("aes-256-gcm", backupKey, nonce);
  decipher.setAAD(Buffer.from("LP24BAK1", "utf8"));
  decipher.setAuthTag(tag);
  const payload = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  const headerLen = payload.readUInt32BE(0);
  const headerJson = payload.subarray(4, 4 + headerLen).toString("utf8");
  const meta = JSON.parse(headerJson) as { sha256: string; size: number };
  const cipherDbBytes = payload.subarray(4 + headerLen);

  const actualSha = crypto.createHash("sha256").update(cipherDbBytes).digest("hex");
  if (actualSha !== meta.sha256 || cipherDbBytes.length !== meta.size) {
    throw new Error("Backup inner checksum mismatch");
  }

  fs.mkdirSync(path.dirname(targetDbPath), { recursive: true });
  fs.writeFileSync(targetDbPath, cipherDbBytes);

  // Verify the restored SQLCipher DB opens with DB_KEY and passes integrity checks
  const conn = openEncryptedDatabase({ dbPath: targetDbPath, dbKey });
  try {
    const integrity = String(
      conn.sqlite.pragma("integrity_check", { simple: true }),
    );
    const fkErrors = conn.sqlite.pragma("foreign_key_check") as unknown[];
    if (integrity !== "ok" || fkErrors.length > 0) {
      throw new Error(
        `Restored DB failed verification (integrity=${integrity}, fkErrors=${fkErrors.length})`,
      );
    }
    return {
      restoredDbPath: targetDbPath,
      integrityCheck: integrity,
      foreignKeyErrors: fkErrors.length,
      sha256Hex: actualSha,
    };
  } finally {
    conn.close();
  }
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const args = process.argv.slice(2);
  const archiveIdx = args.indexOf("--archive");
  const targetIdx = args.indexOf("--target");
  const archive = archiveIdx !== -1 ? args[archiveIdx + 1] : undefined;
  const target = targetIdx !== -1 ? args[targetIdx + 1] : undefined;
  if (!archive || !target) {
    console.error("Usage: npm run restore -- --archive <path.lp24bak> --target <path.sqlite>");
    process.exit(1);
  }
  const res = restoreEncryptedBackup(archive, target);
  console.log("Restore verified:", res);
}
