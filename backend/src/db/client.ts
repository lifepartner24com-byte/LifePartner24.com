import { AsyncLocalStorage } from "node:async_hooks";
import { Binary, type ClientSession, type Db, GridFSBucket, MongoClient } from "mongodb";
import { getEnv } from "@/config/env";
import { isTemporaryDeploymentMode } from "@/config/deployment";

export interface MongoConnection {
  client: MongoClient;
  db: Db;
  gridFs: GridFSBucket;
  close: () => Promise<void>;
}

const sessionStore = new AsyncLocalStorage<ClientSession>();

let singleton: MongoConnection | null = null;
let connectPromise: Promise<MongoConnection> | null = null;

/**
 * Converts a BSON Binary or Buffer value retrieved from MongoDB into a Node.js Buffer.
 */
export function asBuffer(value: Buffer | Binary | Uint8Array): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value && typeof value === "object" && "buffer" in value) {
    const bin = value as Binary;
    const raw = bin.buffer;
    const len = typeof bin.length === "function" ? bin.length() : raw.byteLength;
    return Buffer.from(raw.buffer, raw.byteOffset, Math.min(len, raw.byteLength));
  }
  return Buffer.from(value);
}

export function asNullableBuffer(
  value: Buffer | Binary | Uint8Array | null | undefined,
): Buffer | null {
  if (value === null || value === undefined) return null;
  return asBuffer(value);
}

export async function connectMongo(options?: {
  uri?: string;
  dbName?: string;
}): Promise<MongoConnection> {
  const env = getEnv();
  const uri = options?.uri ?? env.MONGODB_URI;
  const dbName = options?.dbName ?? env.MONGODB_DB_NAME;

  const client = new MongoClient(uri, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 10_000,
  });
  await client.connect();
  const db = client.db(dbName);
  const gridFs = new GridFSBucket(db, { bucketName: "encrypted_files" });

  return {
    client,
    db,
    gridFs,
    close: async () => {
      await client.close();
    },
  };
}

export async function getDbConnection(): Promise<MongoConnection> {
  if (isTemporaryDeploymentMode()) {
    throw new Error("Database access is disabled in temporary preview mode");
  }
  if (singleton) return singleton;
  if (!connectPromise) {
    connectPromise = connectMongo().then((conn) => {
      singleton = conn;
      return conn;
    });
  }
  return connectPromise;
}

export function setDbConnectionForTest(conn: MongoConnection | null): void {
  singleton = conn;
  connectPromise = null;
}

export async function closeDbConnection(): Promise<void> {
  if (singleton) {
    await singleton.close();
    singleton = null;
    connectPromise = null;
  }
}

export function getActiveSession(): ClientSession | undefined {
  return sessionStore.getStore();
}

/**
 * Runs an operation inside a MongoDB ACID transaction when supported (replica set / Atlas).
 * Nested calls reuse the active AsyncLocalStorage ClientSession.
 * Note: Because AsyncLocalStorage propagates `session`, all collection helpers automatically
 * attach `{ session }` to their MongoDB commands without threading `session` through every function!
 */
export async function withTransaction<T>(
  fn: (db: Db) => Promise<T>,
  dbOverride?: Db,
): Promise<T> {
  const conn = await getDbConnection();
  const db = dbOverride ?? conn.db;

  const existingSession = sessionStore.getStore();
  if (existingSession) {
    return fn(db);
  }

  const env = getEnv();
  if (!env.MONGODB_TRANSACTIONS) {
    return fn(db);
  }

  const session = conn.client.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await sessionStore.run(session, () => fn(db));
    });
    return result;
  } catch (err) {
    // Graceful fallback ONLY if explicitly running against a non-replica standalone local mongod
    const msg = err instanceof Error ? err.message : "";
    if (
      msg.includes("Transaction numbers are only allowed on a replica set") ||
      msg.includes("does not support retryable writes")
    ) {
      return fn(db);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export async function getNextSequence(
  db: Db,
  seqName: string,
): Promise<number> {
  const session = getActiveSession();
  const res = await db.collection<{ _id: string; seq: number }>("_counters").findOneAndUpdate(
    { _id: seqName },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after", session },
  );
  return res?.seq ?? 1;
}
