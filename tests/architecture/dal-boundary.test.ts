import fs from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { Project, SyntaxKind } from "ts-morph";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const SRC_DIR = path.join(ROOT, "src");

function isAllowedDbImporter(relPath: string): boolean {
  const norm = relPath.replaceAll("\\", "/");
  return (
    norm.startsWith("src/server/dal/") ||
    norm.startsWith("src/server/db/")
  );
}

describe("Architecture & DAL Boundary", () => {
  it("forbids importing @/server/db or SQLite drivers outside src/server/dal/** and src/server/db/**", () => {
    const project = new Project({
      tsConfigFilePath: path.join(ROOT, "tsconfig.json"),
      skipAddingFilesFromTsConfig: true,
    });
    project.addSourceFilesAtPaths([
      path.join(SRC_DIR, "**/*.ts"),
      path.join(SRC_DIR, "**/*.tsx"),
    ]);

    const violations: string[] = [];

    for (const sourceFile of project.getSourceFiles()) {
      const rel = path.relative(ROOT, sourceFile.getFilePath()).replaceAll("\\", "/");
      if (isAllowedDbImporter(rel)) continue;

      for (const imp of sourceFile.getImportDeclarations()) {
        const spec = imp.getModuleSpecifierValue();
        if (
          spec === "@/server/db" ||
          spec.startsWith("@/server/db/") ||
          spec.includes("better-sqlite3") ||
          spec === "drizzle-orm/better-sqlite3"
        ) {
          violations.push(`${rel} imports forbidden module '${spec}'`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("ensures every exported function in src/server/dal/*.ts takes principal as its first parameter", () => {
    const project = new Project({
      tsConfigFilePath: path.join(ROOT, "tsconfig.json"),
      skipAddingFilesFromTsConfig: true,
    });
    project.addSourceFilesAtPaths([path.join(SRC_DIR, "server/dal/*.ts")]);

    const violations: string[] = [];

    for (const sourceFile of project.getSourceFiles()) {
      const rel = path.relative(ROOT, sourceFile.getFilePath()).replaceAll("\\", "/");
      if (rel.endsWith("/index.ts") || rel.endsWith("/types.ts")) continue;

      for (const fn of sourceFile.getFunctions()) {
        if (!fn.isExported()) continue;
        const firstParam = fn.getParameters()[0];
        const paramName = firstParam?.getName();
        const paramType = firstParam?.getType().getText() ?? "";
        if (!firstParam || !paramName?.includes("principal") || !paramType.includes("Principal")) {
          violations.push(
            `${rel}:${fn.getName() ?? "anon"} first parameter must be principal: Principal (got ${paramName ?? "none"}: ${paramType})`,
          );
        }
      }

      for (const varStmt of sourceFile.getVariableStatements()) {
        if (!varStmt.isExported()) continue;
        for (const decl of varStmt.getDeclarations()) {
          const init = decl.getInitializer();
          if (
            init &&
            (init.getKind() === SyntaxKind.ArrowFunction ||
              init.getKind() === SyntaxKind.FunctionExpression)
          ) {
            violations.push(`${rel}:${decl.getName()} should be an exported function taking principal`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("contains zero payment-gateway packages in package.json", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ].map((d) => d.toLowerCase());

    const banned = [
      "razorpay",
      "stripe",
      "cashfree",
      "paytm",
      "payu",
      "instamojo",
      "paypal",
      "ccavenue",
      "phonepe",
    ];

    const found = allDeps.filter((dep) => banned.some((b) => dep.includes(b)));
    expect(found).toEqual([]);
  });

  it("ESLint no-restricted-imports fails if a route handler imports @/server/db or SQLite driver", async () => {
    const eslint = new ESLint({ cwd: ROOT });
    const results = await eslint.lintText(
      `import { getDbConnection } from "@/server/db/client";\nexport function GET() { return getDbConnection(); }\n`,
      { filePath: path.join(ROOT, "src/app/api/forbidden-probe/route.ts") },
    );
    const messages = results.flatMap((r) => r.messages);
    const restricted = messages.filter((m) => m.ruleId === "no-restricted-imports");
    expect(restricted.length).toBeGreaterThan(0);
    expect(restricted[0]?.severity).toBe(2);
  });
});
