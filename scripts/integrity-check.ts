import { getDbConnection } from "@/server/db/client";
import { verifyAuditChain } from "@/server/dal";
import { generateId } from "@/server/services/crypto";

const conn = getDbConnection();
try {
  const integrity = String(conn.sqlite.pragma("integrity_check", { simple: true }));
  const fkErrors = conn.sqlite.pragma("foreign_key_check") as unknown[];
  const auditRes = verifyAuditChain(
    { kind: "system", job: "integrity-check", requestId: generateId() },
    conn.db,
  );
  console.log(
    JSON.stringify({
      integrity,
      foreignKeyErrors: fkErrors.length,
      auditChainValid: auditRes.valid,
      auditRows: auditRes.count,
    }),
  );
  if (integrity !== "ok" || fkErrors.length > 0 || !auditRes.valid) {
    process.exitCode = 1;
  }
} finally {
  conn.close();
}
