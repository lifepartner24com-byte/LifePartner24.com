import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

describe("DAL & Package Boundary Enforcement", () => {
  it("prevents routes and non-DAL backend modules from importing @/db directly", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const files = walkTsFiles(srcRoot);
    const forbidden: string[] = [];

    for (const file of files) {
      const rel = path.relative(srcRoot, file).replace(/\\/g, "/");
      if (
        rel.startsWith("dal/") ||
        rel.startsWith("db/") ||
        rel === "index.ts" ||
        rel === "services/uploadPipeline.ts"
      ) {
        continue;
      }
      const content = fs.readFileSync(file, "utf8");
      if (
        /from\s+["']@\/db\//.test(content) ||
        /from\s+["']\.\.?\/db\//.test(content) ||
        /from\s+["']mongodb["']/.test(content)
      ) {
        forbidden.push(rel);
      }
    }

    expect(
      forbidden,
      `Routes/services must go through DAL rather than importing @/db or mongodb directly: ${forbidden.join(", ")}`,
    ).toEqual([]);
  });

  it("ensures frontend has zero SQLite, MongoDB, or legacy @/server imports", () => {
    const frontendSrc = path.resolve(process.cwd(), "..", "frontend", "src");
    const files = walkTsFiles(frontendSrc);
    expect(files.length).toBeGreaterThan(10);

    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(frontendSrc, file).replace(/\\/g, "/");
      const content = fs.readFileSync(file, "utf8");
      if (
        /from\s+["']@\/server\//.test(content) ||
        /from\s+["']mongodb["']/.test(content) ||
        /better-sqlite3/.test(content)
      ) {
        violations.push(rel);
      }
    }

    expect(violations).toEqual([]);
  });
});
