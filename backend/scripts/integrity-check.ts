import { verifyAuditChain } from "@/dal";
import { getDbConnection } from "@/db/client";
import { getCollections } from "@/db/collections";
import { generateId } from "@/services/crypto";

async function main() {
  const conn = await getDbConnection();
  try {
    await conn.db.command({ ping: 1 });
    const cols = getCollections(conn.db);

    const auditRes = await verifyAuditChain(
      { kind: "system", job: "integrity-check", requestId: generateId() },
      conn.db,
    );

    const [activePhotos, activeDocs, gridFsFiles] = await Promise.all([
      cols.photos.findAll({ deletedAt: null }, { projection: { fileKey: 1, variants: 1 } }),
      cols.documents.findAll({ deletedAt: null }, { projection: { fileKey: 1, pagesJson: 1 } }),
      conn.gridFs.find({}, { projection: { filename: 1 } }).toArray(),
    ]);
    const gridFsNames = new Set(gridFsFiles.map((f) => f.filename));

    let missingGridFsBlobs = 0;
    for (const p of activePhotos) {
      if (!gridFsNames.has(p.fileKey)) missingGridFsBlobs += 1;
      try {
        const variants = JSON.parse(p.variants) as Array<{ fileKey?: string }>;
        for (const v of variants) {
          if (v.fileKey && !gridFsNames.has(v.fileKey)) missingGridFsBlobs += 1;
        }
      } catch {
        missingGridFsBlobs += 1;
      }
    }
    for (const d of activeDocs) {
      if (!gridFsNames.has(d.fileKey)) missingGridFsBlobs += 1;
      try {
        const pages = JSON.parse(d.pagesJson) as Array<{ fileKey?: string }>;
        for (const pg of pages) {
          if (pg.fileKey && !gridFsNames.has(pg.fileKey)) missingGridFsBlobs += 1;
        }
      } catch {
        missingGridFsBlobs += 1;
      }
    }

    const report = {
      ping: "ok",
      auditChainValid: auditRes.valid,
      auditRows: auditRes.count,
      brokenAtId: auditRes.brokenAtId ?? null,
      gridFsFiles: gridFsFiles.length,
      missingGridFsBlobs,
    };
    console.log(JSON.stringify(report));

    if (!auditRes.valid || missingGridFsBlobs > 0) {
      process.exitCode = 1;
    }
  } finally {
    await conn.close();
  }
}

void main();
