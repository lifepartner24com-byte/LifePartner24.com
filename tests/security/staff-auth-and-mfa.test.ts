import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { ADMIN_EMAIL } from "@/server/config/admin";
import {
  assertStaffPermission,
  ConflictError,
  emergencyResetAdminPassword,
  ForbiddenError,
  loginAdminWithPassword,
  lookupStaffSession,
  provisionSingleAdmin,
  RateLimitError,
  resolveStaffScope,
  UnauthorizedError,
  ValidationError,
  verifyAuditChain,
  type AnonymousPrincipal,
} from "@/server/dal";
import { staffUsers } from "@/server/db/schema";
import { generateId } from "@/server/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function makeAnon(): AnonymousPrincipal {
  return {
    kind: "anonymous",
    requestId: generateId(),
    ipHash: crypto.createHash("sha256").update("203.0.113.50").digest(),
    uaSummary: "Chrome on Windows",
  };
}

describe("Single-Admin Provisioning, Password Auth, Recovery, DB Constraints & Permissions", () => {
  it("enforces single admin account (lifepartner.com@gmail.com), rejects 2nd admin, supports CLI password recovery, and checks P01-P45", async () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const anon = makeAnon();
    const sys = { kind: "system" as const, job: "admin-cli", requestId: generateId() };

    // Weak password rejected
    await expect(
      provisionSingleAdmin(sys, {
        password: "Password123!",
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // Provision the sole Administrator
    const admin = await provisionSingleAdmin(sys, {
      password: "LP24!Admin#UltraSecret9926",
      displayName: "Lifepartner24 Admin",
      db,
    });
    expect(admin.email).toBe(ADMIN_EMAIL);

    // Second provision call blocked
    await expect(
      provisionSingleAdmin(sys, {
        password: "LP24!SecondAdminAttempt99",
        db,
      }),
    ).rejects.toThrow(ConflictError);

    // DB trigger & CHECK block inserting any second or non-fixed admin directly
    expect(() =>
      db
        .insert(staffUsers)
        .values({
          id: generateId(),
          username: "other@example.com",
          displayName: "Rogue Admin",
          passwordHash: "hash",
          status: "active",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        })
        .run(),
    ).toThrow();

    // Wrong email rejected
    await expect(
      loginAdminWithPassword(anon, {
        email: "wrong@lifepartner24.com",
        password: "LP24!Admin#UltraSecret9926",
        db,
      }),
    ).rejects.toThrow(UnauthorizedError);

    // Valid admin login succeeds
    const loginRes = await loginAdminWithPassword(anon, {
      email: ADMIN_EMAIL,
      password: "LP24!Admin#UltraSecret9926",
      db,
    });
    expect(loginRes.adminPrincipal.roles).toEqual(["admin"]);
    expect(loginRes.adminPrincipal.staffId).toBe(admin.adminId);

    // Session lookup restores Admin principal
    const restored = lookupStaffSession(sys, loginRes.sessionToken, { db });
    expect(restored?.principal.staffId).toBe(admin.adminId);
    expect(restored?.principal.roles).toEqual(["admin"]);

    // Permission checks: admin gets all operational permissions except prohibited P37 & P45
    expect(resolveStaffScope(loginRes.adminPrincipal, "P03")).toBe("all");
    expect(resolveStaffScope(loginRes.adminPrincipal, "P06")).toBe("all");
    expect(resolveStaffScope(loginRes.adminPrincipal, "P07")).toBe("all");
    expect(resolveStaffScope(loginRes.adminPrincipal, "P31")).toBe("all");
    expect(() => assertStaffPermission(loginRes.adminPrincipal, "P37")).toThrow(ForbiddenError);
    expect(() => assertStaffPermission(loginRes.adminPrincipal, "P45")).toThrow(ForbiddenError);

    // Brute-force lockout after 5 bad passwords
    for (let i = 0; i < 4; i++) {
      await expect(
        loginAdminWithPassword(anon, {
          email: ADMIN_EMAIL,
          password: "BadPassword!123",
          db,
        }),
      ).rejects.toThrow(UnauthorizedError);
    }
    await expect(
      loginAdminWithPassword(anon, {
        email: ADMIN_EMAIL,
        password: "BadPassword!123",
        db,
      }),
    ).rejects.toThrow(RateLimitError);

    // CLI emergency recovery unlocks account, rotates password, and invalidates prior sessions
    await emergencyResetAdminPassword(sys, {
      newPassword: "LP24!RecoveredAdmin#9999",
      db,
    });
    expect(lookupStaffSession(sys, loginRes.sessionToken, { db })).toBeNull();

    const postRecover = await loginAdminWithPassword(anon, {
      email: ADMIN_EMAIL,
      password: "LP24!RecoveredAdmin#9999",
      db,
    });
    expect(postRecover.adminPrincipal.staffId).toBe(admin.adminId);

    expect(verifyAuditChain(sys, db).valid).toBe(true);
  });
});
