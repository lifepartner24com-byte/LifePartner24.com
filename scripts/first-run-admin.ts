import { createSetupToken } from "@/server/dal";
import { getDbConnection } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import { generateId } from "@/server/services/crypto";

const conn = getDbConnection();
try {
  runMigrations(conn);
  const { rawToken, expiresAt } = createSetupToken(
    { kind: "system", job: "first-run-admin", requestId: generateId() },
    { db: conn.db },
  );
  console.log("One-time first-run setup token (expires at " + new Date(expiresAt).toISOString() + "):");
  console.log(rawToken);
  console.log("Submit via POST /api/desk/auth/setup (or /desk/setup UI in Phase 3B).");
} finally {
  conn.close();
}
