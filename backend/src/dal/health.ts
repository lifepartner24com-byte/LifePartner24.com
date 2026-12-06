import { getDbConnection } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import type { SystemPrincipal } from "./types";

export async function checkDatabaseHealth(_principal: SystemPrincipal): Promise<{
  ok: boolean;
  migrationsApplied: string[];
}> {
  const conn = await getDbConnection();
  const res = await runMigrations(conn);
  await conn.db.command({ ping: 1 });
  return { ok: true, migrationsApplied: res.applied };
}
