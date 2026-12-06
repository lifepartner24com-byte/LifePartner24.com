import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BSON } from "mongodb";
import { getEnv } from "@/config/env";
import { getDbConnection, type MongoConnection } from "@/db/client";

export interface BackupResult {
  archivePath: string;
  collectionCount: number;
  documentCount: number;
  gridFsFileCount: number;
  plaintextPayloadBytes: number;
  sha256Hex: string;
}

export interface MongoBackupSnapshot {
  format: "LP24MONGO1";
  createdAt: string;
  collections: Record<string, unknown[]>;
  gridFsFiles: Array<{
    filename: string;
    metadata?: Record<string, unknown>;
    dataBase64: string;
  }>;
}

const GRIDFS_INTERNAL_PREFIX = "encrypted_files.";

/**
 * Exports all MongoDB collections and GridFS encrypted file blobs into a single
 * EJSON snapshot and encrypts it inside an AES-256-GCM `.lp24bak` envelope using
 * BACKUP_KEY. Field-level ciphertext and GridFS wrapped DEKs remain encrypted inside.
 */
export async function createEncryptedBackup(
  conn: MongoConnection,
  options: { backupDir?: string; backupKeyHex?: string; now?: number } = {},
): Promise<BackupResult> {
  const env = getEnv();
  const backupDir = options.backupDir ?? env.BACKUP_DIR;
  const backupKey = Buffer.from(options.backupKeyHex ?? env.BACKUP_KEY, "hex");
  const now = options.now ?? Date.now();

  fs.mkdirSync(backupDir, { recursive: true });

  const collectionInfos = await conn.db.listCollections().toArray();
  const collections: Record<string, unknown[]> = {};
  let documentCount = 0;

  for (const info of collectionInfos.sort((a, b) => a.name.localeCompare(b.name))) {
    if (info.name.startsWith("system.") || info.name.startsWith(GRIDFS_INTERNAL_PREFIX)) {
      continue;
    }
    const docs = await conn.db.collection(info.name).find({}).toArray();
    collections[info.name] = docs;
    documentCount += docs.length;
  }

  const gridFsFiles: MongoBackupSnapshot["gridFsFiles"] = [];
  const files = await conn.gridFs.find({}).toArray();
  for (const fileDoc of files) {
    const chunks: Buffer[] = [];
    const stream = conn.gridFs.openDownloadStream(fileDoc._id);
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    gridFsFiles.push({
      filename: fileDoc.filename,
      metadata: fileDoc.metadata as Record<string, unknown> | undefined,
      dataBase64: Buffer.concat(chunks).toString("base64"),
    });
  }

  const snapshot: MongoBackupSnapshot = {
    format: "LP24MONGO1",
    createdAt: new Date(now).toISOString(),
    collections,
    gridFsFiles,
  };

  const snapshotBytes = Buffer.from(BSON.EJSON.stringify(snapshot, { relaxed: false }), "utf8");
  const sha256Hex = crypto.createHash("sha256").update(snapshotBytes).digest("hex");

  const header = Buffer.from(
    JSON.stringify({
      format: "LP24MONGO1",
      createdAt: snapshot.createdAt,
      sha256: sha256Hex,
      size: snapshotBytes.length,
    }) + "\n",
    "utf8",
  );

  const payload = Buffer.concat([Buffer.alloc(4), header, snapshotBytes]);
  payload.writeUInt32BE(header.length, 0);

  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", backupKey, nonce);
  cipher.setAAD(Buffer.from("LP24MONGO1", "utf8"));
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();

  const stamp = new Date(now).toISOString().replace(/[:.]/g, "-");
  const archivePath = path.join(backupDir, `lifepartner24-${stamp}.lp24bak`);
  fs.writeFileSync(
    archivePath,
    Buffer.concat([Buffer.from("LP24MONGO1"), nonce, encrypted, tag]),
  );

  return {
    archivePath,
    collectionCount: Object.keys(collections).length,
    documentCount,
    gridFsFileCount: gridFsFiles.length,
    plaintextPayloadBytes: snapshotBytes.length,
    sha256Hex,
  };
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const conn = await getDbConnection();
  try {
    const res = await createEncryptedBackup(conn);
    console.log("Backup created:", res);
  } finally {
    await conn.close();
  }
}
