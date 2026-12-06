import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import type { Database as BetterSqlite3Client, RunResult } from "better-sqlite3";
import {
  createTableRelationsHelpers,
  extractTablesRelationalConfig,
  type ExtractTablesWithRelations,
} from "drizzle-orm/relations";
import { BaseSQLiteDatabase, SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { BetterSQLiteSession } from "drizzle-orm/better-sqlite3/session";
import { getEnv } from "@/server/config/env";
import { isTemporaryDeploymentMode } from "@/server/config/deployment";
import * as schema from "./schema";

type SchemaTables = ExtractTablesWithRelations<typeof schema>;

export type AppDb = BaseSQLiteDatabase<"sync", RunResult, typeof schema, SchemaTables>;

export interface DbConnection {
  db: AppDb;
  sqlite: Database.Database;
  close: () => void;
}

function escapeSqlLiteral(val: string): string {
  return val.replaceAll("'", "''");
}

export interface OpenDbOptions {
  dbPath?: string;
  dbKey?: string;
  onQuery?: (sql: string) => void;
  runMigrations?: boolean;
}

let singleton: DbConnection | null = null;

function createDrizzleWithSqlCipher(sqlite: Database.Database): AppDb {
  const dialect = new SQLiteSyncDialect();
  const tablesConfig = extractTablesRelationalConfig(
    schema,
    createTableRelationsHelpers,
  );
  const relSchema = {
    fullSchema: schema,
    schema: tablesConfig.tables as SchemaTables,
    tableNamesMap: tablesConfig.tableNamesMap,
  };
  const session = new BetterSQLiteSession<typeof schema, SchemaTables>(
    sqlite as unknown as BetterSqlite3Client,
    dialect,
    relSchema,
  );
  return new BaseSQLiteDatabase<"sync", RunResult, typeof schema, SchemaTables>(
    "sync",
    dialect,
    session,
    relSchema,
  );
}

export function openEncryptedDatabase(options: OpenDbOptions = {}): DbConnection {
  const env = getEnv();
  const dbPath = options.dbPath ?? env.DB_PATH;
  const dbKey = options.dbKey ?? env.DB_KEY;

  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath, {
    verbose: options.onQuery
      ? (message?: unknown) => {
          if (typeof message === "string") options.onQuery?.(message);
        }
      : undefined,
  });

  sqlite.pragma("cipher='sqlcipher'");
  sqlite.pragma("legacy=4");
  sqlite.pragma(`key='${escapeSqlLiteral(dbKey)}'`);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("synchronous = NORMAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("journal_size_limit = 67108864");

  // Verify the key immediately against sqlite_master
  sqlite.prepare("SELECT count(*) FROM sqlite_master").get();

  const db = createDrizzleWithSqlCipher(sqlite);

  return {
    db,
    sqlite,
    close: () => sqlite.close(),
  };
}

export function getDbConnection(): DbConnection {
  if (isTemporaryDeploymentMode()) {
    throw new Error(
      "Database-backed features are disabled in temporary deployment mode.",
    );
  }
  if (!singleton) {
    singleton = openEncryptedDatabase();
  }
  return singleton;
}

export function resetDbSingletonForTest(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Cannot reset DB singleton in production");
  }
  if (singleton) {
    singleton.close();
    singleton = null;
  }
}
