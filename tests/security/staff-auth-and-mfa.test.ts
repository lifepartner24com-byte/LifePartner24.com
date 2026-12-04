import crypto from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose";
import * as OTPAuth from "otpauth";
import { afterEach, describe, expect, it } from "vitest";
import { verifyCloudflareAccessJwt } from "@/server/auth/accessJwt";
import {
  assertStaffPermission,
  ConflictError,
  createSetupToken,
  createStaffUser,
  ForbiddenError,
  loginStaffPassword,
  lookupStaffSession,
  RateLimitError,
  resolveStaffScope,
  setupFirstAdmin,
  UnauthorizedError,
  updateStaffRoles,
  ValidationError,
  verifyAuditChain,
  verifyStaffTotpOrRecovery,
  type AnonymousPrincipal,
} from "@/server/dal";
import { staffAlerts } from "@/server/db/schema";
import { generateId } from "@/server/services/crypto";
import { createTestDbHarness, initTestEnv, type TestDbHarness } from "../helpers/test-env";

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

describe("Staff Auth, Cloudflare Access JWT, Argon2id, HIBP, TOTP MFA & Permission Matrix", () => {
  it("verifies Cloudflare Access JWT and rejects missing/wrong-audience assertions", async () => {
    initTestEnv();
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "cf-test-key";
    const keyResolver: JWTVerifyGetKey = async () => publicKey;

    const validJwt = await new SignJWT({ email: "admin@lifepartner24.com" })
      .setProtectedHeader({ alg: "RS256", kid: "cf-test-key" })
      .setIssuer("https://lp24.cloudflareaccess.com")
      .setAudience("aud-lp24-desk")
      .setSubject("cf-sub-admin-1")
      .setExpirationTime("5m")
      .sign(privateKey);

    const reqOk = new Request("https://desk.lifepartner24.com/api/desk/auth/login", {
      headers: { "cf-access-jwt-assertion": validJwt },
    });
    const identity = await verifyCloudflareAccessJwt(reqOk, {
      keyResolver,
      teamDomain: "https://lp24.cloudflareaccess.com",
      audience: "aud-lp24-desk",
    });
    expect(identity.sub).toBe("cf-sub-admin-1");
    expect(identity.email).toBe("admin@lifepartner24.com");

    // Wrong audience rejected
    await expect(
      verifyCloudflareAccessJwt(reqOk, {
        keyResolver,
        teamDomain: "https://lp24.cloudflareaccess.com",
        audience: "wrong-aud",
      }),
    ).rejects.toThrow(UnauthorizedError);

    // Missing header rejected
    await expect(
      verifyCloudflareAccessJwt(new Request("https://desk.lifepartner24.com/"), {
        keyResolver,
        teamDomain: "https://lp24.cloudflareaccess.com",
        audience: "aud-lp24-desk",
      }),
    ).rejects.toThrow(UnauthorizedError);
  });

  it("enforces first-run admin setup, HIBP check, lockout, TOTP replay guard, recovery codes, after-hours alert, and P01-P45", async () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const anon = makeAnon();
    const sys = { kind: "system" as const, job: "first-run", requestId: generateId() };

    const { rawToken } = createSetupToken(sys, { db });

    // Reject weak password
    await expect(
      setupFirstAdmin(anon, {
        setupToken: rawToken,
        username: "admin1",
        displayName: "Chief Admin",
        email: "admin@lifepartner24.com",
        password: "short",
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // Reject breached password via k-anonymity HIBP mock
    const breachedPwd = "CorrectHorseBatteryStaple99!";
    const breachedSha1 = crypto
      .createHash("sha1")
      .update(breachedPwd)
      .digest("hex")
      .toUpperCase();
    await expect(
      setupFirstAdmin(anon, {
        setupToken: rawToken,
        username: "admin1",
        displayName: "Chief Admin",
        email: "admin@lifepartner24.com",
        password: breachedPwd,
        hibpFetchOptions: {
          lookup: async () => [{ address: "104.18.1.1" }],
          fetchImpl: async () =>
            new Response(`${breachedSha1.slice(5)}:42\r\n`, { status: 200 }),
        },
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // Succeed with unique strong password
    const strongPwd = "Lp24!UniqueOffice#Vault2026";
    const setup = await setupFirstAdmin(anon, {
      setupToken: rawToken,
      username: "admin1",
      displayName: "Chief Admin",
      email: "admin@lifepartner24.com",
      password: strongPwd,
      hibpFetchOptions: {
        lookup: async () => [{ address: "104.18.1.1" }],
        fetchImpl: async () => new Response("00000000000000000000000000000000000:1\r\n", { status: 200 }),
      },
      db,
    });
    expect(setup.recoveryCodes).toHaveLength(10);

    // Setup permanently disabled once admin exists
    await expect(
      setupFirstAdmin(anon, {
        setupToken: rawToken,
        username: "admin2",
        displayName: "Attacker",
        email: "x@lifepartner24.com",
        password: strongPwd,
        hibpFetchOptions: {
          lookup: async () => [{ address: "104.18.1.1" }],
          fetchImpl: async () => new Response("", { status: 200 }),
        },
        db,
      }),
    ).rejects.toThrow(ConflictError);

    // Lockout after 5 bad passwords (generic error message)
    const outsideOfficeHoursUtc = Date.UTC(2026, 11, 4, 20, 0, 0); // 01:30 IST next day (after hours)
    for (let i = 0; i < 4; i++) {
      await expect(
        loginStaffPassword(anon, {
          username: "admin1",
          password: "wrong-password-123",
          accessJwtSub: "cf-sub-1",
          now: outsideOfficeHoursUtc + i * 1000,
          db,
        }),
      ).rejects.toThrow("Invalid credentials");
    }
    await expect(
      loginStaffPassword(anon, {
        username: "admin1",
        password: "wrong-password-123",
        accessJwtSub: "cf-sub-1",
        now: outsideOfficeHoursUtc + 5000,
        db,
      }),
    ).rejects.toThrow(RateLimitError);

    // After lockout window expires (+2 min), valid password yields pre_mfa session
    const tLogin = outsideOfficeHoursUtc + 120_000;
    const pre = await loginStaffPassword(anon, {
      username: "admin1",
      password: strongPwd,
      accessJwtSub: "cf-sub-1",
      now: tLogin,
      db,
    });
    expect(pre.mfaRequired).toBe(true);

    // pre_mfa token cannot be used as full staff session
    expect(lookupStaffSession(anon, pre.preMfaToken, { now: tLogin, db })).toBeNull();

    // Verify valid TOTP
    const totp = new OTPAuth.TOTP({
      issuer: "Lifepartner24 Desk",
      label: "admin1",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(setup.totpSecretBase32),
    });
    const code = totp.generate({ timestamp: tLogin });

    const mfaRes = await verifyStaffTotpOrRecovery(anon, {
      preMfaToken: pre.preMfaToken,
      code,
      now: tLogin,
      db,
    });
    expect(mfaRes.afterHours).toBe(true);
    expect(db.select().from(staffAlerts).all().some((a) => a.kind === "after_hours_access")).toBe(true);

    // Replaying the SAME TOTP code in the same 30s step fails!
    const pre2 = await loginStaffPassword(anon, {
      username: "admin1",
      password: strongPwd,
      accessJwtSub: "cf-sub-1",
      now: tLogin + 1000,
      db,
    });
    await expect(
      verifyStaffTotpOrRecovery(anon, {
        preMfaToken: pre2.preMfaToken,
        code,
        now: tLogin + 1000,
        db,
      }),
    ).rejects.toThrow(UnauthorizedError);

    // Recovery code works ONCE and cannot be reused
    const recoveryRes = await verifyStaffTotpOrRecovery(anon, {
      preMfaToken: pre2.preMfaToken,
      code: setup.recoveryCodes[0]!,
      now: tLogin + 2000,
      db,
    });
    expect(recoveryRes.staffPrincipal.mfa).toBe(true);

    const pre3 = await loginStaffPassword(anon, {
      username: "admin1",
      password: strongPwd,
      accessJwtSub: "cf-sub-1",
      now: tLogin + 3000,
      db,
    });
    await expect(
      verifyStaffTotpOrRecovery(anon, {
        preMfaToken: pre3.preMfaToken,
        code: setup.recoveryCodes[0]!,
        now: tLogin + 3000,
        db,
      }),
    ).rejects.toThrow(UnauthorizedError);

    // Permission matrix tests (create Desk + Matchmaker users)
    const adminPrincipal = recoveryRes.staffPrincipal;
    expect(resolveStaffScope(adminPrincipal, "P45")).toBe("none");
    expect(() => assertStaffPermission(adminPrincipal, "P45")).toThrow(ForbiddenError);
    expect(() =>
      updateStaffRoles(adminPrincipal, {
        targetStaffId: adminPrincipal.staffId,
        roleKeys: ["registration_desk"],
        db,
      }),
    ).toThrow(ForbiddenError);

    const noBreach = {
      lookup: async () => [{ address: "104.18.1.1" }],
      fetchImpl: async () => new Response("", { status: 200 }),
    };

    const deskCreated = await createStaffUser(adminPrincipal, {
      username: "desk1",
      displayName: "Desk Agent",
      email: "desk1@lifepartner24.com",
      password: "DeskUser#Strong2026!",
      roleKeys: ["registration_desk"],
      hibpFetchOptions: noBreach,
      db,
    });
    const mmCreated = await createStaffUser(adminPrincipal, {
      username: "mm1",
      displayName: "Matchmaker",
      email: "mm1@lifepartner24.com",
      password: "Matchmaker#Strong2026!",
      roleKeys: ["matchmaker"],
      hibpFetchOptions: noBreach,
      db,
    });

    const deskPrincipal = {
      kind: "staff" as const,
      staffId: deskCreated.staffId,
      displayName: "Desk Agent",
      roles: ["registration_desk" as const],
      sessionId: "s_desk",
      mfa: true,
      accessJwtSub: "sub_desk",
      requestId: "req1",
    };
    const mmPrincipal = {
      kind: "staff" as const,
      staffId: mmCreated.staffId,
      displayName: "Matchmaker",
      roles: ["matchmaker" as const],
      sessionId: "s_mm",
      mfa: true,
      accessJwtSub: "sub_mm",
      requestId: "req2",
    };

    // Approved change 3: Desk has NO access to P06; Matchmaker has NO access to P07
    expect(() =>
      assertStaffPermission(deskPrincipal, "P06", { assignedDeskId: deskCreated.staffId }),
    ).toThrow(ForbiddenError);
    expect(() =>
      assertStaffPermission(deskPrincipal, "P07", { assignedDeskId: deskCreated.staffId }),
    ).not.toThrow();

    expect(() =>
      assertStaffPermission(mmPrincipal, "P07", { assignedMatchmakerId: mmCreated.staffId }),
    ).toThrow(ForbiddenError);
    expect(() =>
      assertStaffPermission(mmPrincipal, "P06", { assignedMatchmakerId: mmCreated.staffId }),
    ).not.toThrow();

    // Role change rotates target user's sessions
    const deskLogin = await loginStaffPassword(anon, {
      username: "desk1",
      password: "DeskUser#Strong2026!",
      accessJwtSub: "cf-desk-1",
      now: tLogin + 5000,
      db,
    });
    const deskTotp = new OTPAuth.TOTP({
      secret: OTPAuth.Secret.fromBase32(deskCreated.totpSecretBase32),
    }).generate({ timestamp: tLogin + 5000 });
    const deskMfa = await verifyStaffTotpOrRecovery(anon, {
      preMfaToken: deskLogin.preMfaToken,
      code: deskTotp,
      now: tLogin + 5000,
      db,
    });
    expect(lookupStaffSession(anon, deskMfa.sessionToken, { now: tLogin + 6000, db })).not.toBeNull();

    updateStaffRoles(adminPrincipal, {
      targetStaffId: deskCreated.staffId,
      roleKeys: ["registration_desk", "accounts"],
      now: tLogin + 7000,
      db,
    });
    expect(lookupStaffSession(anon, deskMfa.sessionToken, { now: tLogin + 8000, db })).toBeNull();

    // Audit hash chain must be 100% valid
    const chain = verifyAuditChain(adminPrincipal, db);
    expect(chain.valid).toBe(true);
    expect(chain.count).toBeGreaterThan(0);
  });
});
