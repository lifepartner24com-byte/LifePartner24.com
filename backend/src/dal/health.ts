import { getDbConnection } from "@/db/client";
import type { SystemPrincipal } from "./types";

export async function checkDatabaseHealth(_principal: SystemPrincipal): Promise<{
  ok: boolean;
}> {
  const conn = await getDbConnection();
  await conn.db.command({ ping: 1 });
  return { ok: true };
}
