import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BSON } from "mongodb";
import { getEnv } from "@/config/env";
import { verifyAuditChain } from "@/dal";
import { connectMongo, type MongoConnection } from "@/db/client";
import { ensureIndexes } from "@/db/indexes";
import { generateId } from "@/services/crypto";
import type { MongoBackupSnapshot } from "./backup";

export interface RestoreResult {
  dbName: string;
  restoredCollections: number;
  restoredDocuments: number;
  restoredGridFsFiles: number;
  auditChainValid: boolean;
  sha256Hex: string;
}

const MAGIC = "LP24MONGO1";

export async function restoreEncryptedBackup(
  archivePath: string,
  options: {
    targetUri?: string;
    targetDbName?: string;
    conn?: MongoConnection;
    backupKeyHex?: string;
  } = {},
): Promise<RestoreResult> {
  const env = getEnv();
  const backupKey = Buffer.from(options.backupKeyHex ?? env.BACKUP_KEY, "hex");

  const raw = fs.readFileSync(archivePath);
  const magic = raw.subarray(0, MAGIC.length).toString("utf8");
  if (magic !== MAGIC) {
    throw new Error(`Invalid backup archive header (expected ${MAGIC})`);
  }

  const nonce = raw.subarray(MAGIC.length, MAGIC.length + 12);
  const tag = raw.subarray(raw.length - 16);
  const ciphertext = raw.subarray(MAGIC.length + 12, raw.length - 16);

  const decipher = crypto.createDecipheriv("aes-256-gcm", backupKey, nonce);
  decipher.setAAD(Buffer.from(MAGIC, "utf8"));
  decipher.setAuthTag(tag);
  const payload = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  const headerLen = payload.readUInt32BE(0);
  const headerJson = payload.subarray(4, 4 + headerLen).toString("utf8");
  const meta = JSON.parse(headerJson) as { sha256: string; size: number };
  const snapshotBytes = payload.subarray(4 + headerLen);

  const actualSha = crypto.createHash("sha256").update(snapshotBytes).digest("hex");
  if (actualSha !== meta.sha256 || snapshotBytes.length !== meta.size) {
    throw new Error("Backup inner checksum mismatch");
  }

  const snapshot = BSON.EJSON.parse(snapshotBytes.toString("utf8"), {
    relaxed: false,
  }) as MongoBackupSnapshot;

  const ownConn = !options.conn;
  const conn =
    options.conn ??
    (await connectMongo({
      uri: options.targetUri ?? env.MONGODB_URI,
      dbName: options.targetDbName ?? env.MONGODB_DB_NAME,
    }));

  try {
    // Drop existing data in the target database cleanly before restoring
    await conn.db.dropDatabase();

    let restoredCollections = 0;
    let restoredDocuments = 0;

    for (const [colName, docs] of Object.entries(snapshot.collections)) {
      if (!Array.isArray(docs) || docs.length === 0) {
        await conn.db.createCollection(colName);
      } else {
        await conn.db.collection(colName).insertMany(docs as Record<string, unknown>[]);
        restoredDocuments += docs.length;
      }
      restoredCollections += 1;
    }

    let restoredGridFsFiles = 0;
    for (const fileEntry of snapshot.gridFsFiles) {
      const bytes = Buffer.from(fileEntry.dataBase64, "base64");
      const uploadStream = conn.gridFs.openUploadStream(fileEntry.filename, {
        metadata: fileEntry.metadata,
      });
      await new Promise<void>((resolve, reject) => {
        uploadStream.on("error", reject);
        uploadStream.on("finish", () => resolve());
        uploadStream.end(bytes);
      });
      restoredGridFsFiles += 1;
    }

    await ensureIndexes(conn.db);

    const auditRes = await verifyAuditChain(
      { kind: "system", job: "restore-verify", requestId: generateId() },
      conn.db,
    );
    if (!auditRes.valid) {
      throw new Error(
        `Restored DB failed audit chain verification at id=${auditRes.brokenAtId}`,
      );
    }

    return {
      dbName: conn.db.databaseName,
      restoredCollections,
      restoredDocuments,
      restoredGridFsFiles,
      auditChainValid: auditRes.valid,
      sha256Hex: actualSha,
    };
  } finally {
    if (ownConn) {
      await conn.close();
    }
  }
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const args = process.argv.slice(2);
  const archiveIdx = args.indexOf("--archive");
  const dbIdx = args.indexOf("--db");
  const archive = archiveIdx !== -1 ? args[archiveIdx + 1] : undefined;
  const targetDbName = dbIdx !== -1 ? args[dbIdx + 1] : undefined;
  if (!archive) {
    console.error("Usage: npm run restore -- --archive <path.lp24bak> [--db <targetDbName>]");
    process.exit(1);
  }
  const res = await restoreEncryptedBackup(archive, { targetDbName });
  console.log("Restore verified:", res);
}
