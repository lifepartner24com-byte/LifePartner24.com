import { getDbConnection } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import type { SystemPrincipal } from "./types";

export function checkDatabaseHealth(_principal: SystemPrincipal): {
  ok: boolean;
  migrationsApplied: string[];
} {
  const conn = getDbConnection();
  const res = runMigrations(conn);
  conn.sqlite.prepare("SELECT 1").get();
  return { ok: true, migrationsApplied: res.applied };
}
