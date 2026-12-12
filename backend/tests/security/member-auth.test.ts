import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { ADMIN_EMAIL } from "@/config/admin";
import {
  changeMemberPassword,
  completeMobileOtpSetup,
  ConflictError,
  loginMemberWithPassword,
  loginOrRegisterMemberWithGoogle,
  lookupMemberSession,
  RateLimitError,
  registerMemberAccount,
  requestMemberPasswordReset,
  requestMobileLoginOtp,
  resetMemberPasswordWithToken,
  revokeOwnSession,
  UnauthorizedError,
  ValidationError,
  verifyAuditChain,
  verifyMobileLoginOtp,
  type AnonymousPrincipal,
} from "@/dal";
import { generateId } from "@/services/crypto";
import { ConsoleEmailSender } from "@/services/email";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(async () => {
  await harness?.cleanup();
  harness = null;
});

function makeAnon(): AnonymousPrincipal {
  return {
    kind: "anonymous",
    requestId: generateId(),
    ipHash: crypto.createHash("sha256").update("203.0.113.10").digest(),
    uaSummary: "Chrome on Windows",
  };
}

describe("Member Password Auth, Email Reset, Sessions & Account Protection", () => {
  it("registers a member, logs in by email or phone, rotates/changes password, and supports email reset", async () => {
    harness = await createTestDbHarness();
    const db = harness.conn.db;
    const anon = makeAnon();
    const emailSender = new ConsoleEmailSender();

    // Admin email cannot register as regular member
    await expect(
      registerMemberAccount(anon, {
        fullName: "Fake Admin",
        email: ADMIN_EMAIL,
        phoneRaw: "9876543210",
        password: "StrongUserPass!2026",
        confirmPassword: "StrongUserPass!2026",
        termsAccepted: true,
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // Valid registration creates account + signed-in session
    const reg = await registerMemberAccount(anon, {
      fullName: "Ananya Sharma",
      email: "ananya@example.com",
      phoneRaw: "9876543210",
      password: "StrongUserPass!2026",
      confirmPassword: "StrongUserPass!2026",
      termsAccepted: true,
      db,
    });
    expect(reg.sessionToken).toBeTruthy();

    // Duplicate email or phone blocked
    await expect(
      registerMemberAccount(anon, {
        fullName: "Duplicate User",
        email: "ananya@example.com",
        phoneRaw: "9999999999",
        password: "StrongUserPass!2026",
        confirmPassword: "StrongUserPass!2026",
        termsAccepted: true,
        db,
      }),
    ).rejects.toThrow(ConflictError);

    // Lookup active session
    const session = await lookupMemberSession(
      { kind: "system", job: "auth", requestId: generateId() },
      reg.sessionToken,
      { db },
    );
    expect(session?.principal.accountId).toBe(reg.accountId);

    // Login via email AND login via mobile phone both work
    const emailLogin = await loginMemberWithPassword(anon, {
      identifier: "ananya@example.com",
      password: "StrongUserPass!2026",
      db,
    });
    expect(emailLogin.accountId).toBe(reg.accountId);

    const phoneLogin = await loginMemberWithPassword(anon, {
      identifier: "+91 98765 43210",
      password: "StrongUserPass!2026",
      db,
    });
    expect(phoneLogin.accountId).toBe(reg.accountId);

    // Change password in-account
    await expect(
      changeMemberPassword(session!.principal, {
        currentPassword: "WrongCurrentPassword!",
        newPassword: "NewStrongPass!2027",
        confirmPassword: "NewStrongPass!2027",
        db,
      }),
    ).rejects.toThrow(UnauthorizedError);

    await changeMemberPassword(session!.principal, {
      currentPassword: "StrongUserPass!2026",
      newPassword: "NewStrongPass!2027",
      confirmPassword: "NewStrongPass!2027",
      db,
    });

    // Old password rejected, new password accepted
    await expect(
      loginMemberWithPassword(anon, {
        identifier: "ananya@example.com",
        password: "StrongUserPass!2026",
        db,
      }),
    ).rejects.toThrow(UnauthorizedError);

    const afterChange = await loginMemberWithPassword(anon, {
      identifier: "ananya@example.com",
      password: "NewStrongPass!2027",
      db,
    });
    expect(afterChange.accountId).toBe(reg.accountId);

    // Password reset via email token (admin email silently ignored!)
    const adminReset = await requestMemberPasswordReset(anon, {
      email: ADMIN_EMAIL,
      db,
    });
    expect(adminReset.resetToken).toBeNull();

    const userReset = await requestMemberPasswordReset(anon, {
      email: "ananya@example.com",
      db,
    });
    expect(userReset.resetToken).toBeTruthy();
    expect(userReset.recipientEmail).toBe("ananya@example.com");

    await emailSender.send({
      to: userReset.recipientEmail!,
      subject: "Reset password",
      text: `https://lifepartner24.com/reset-password?token=${userReset.resetToken}`,
    });
    expect(emailSender.sent.length).toBe(1);

    await expect(
      resetMemberPasswordWithToken(anon, {
        token: userReset.resetToken!,
        newPassword: "short",
        confirmPassword: "short",
        db,
      }),
    ).rejects.toThrow(ValidationError);

    await resetMemberPasswordWithToken(anon, {
      token: userReset.resetToken!,
      newPassword: "ResetStrongPass!2028",
      confirmPassword: "ResetStrongPass!2028",
      db,
    });

    // Token cannot be reused
    await expect(
      resetMemberPasswordWithToken(anon, {
        token: userReset.resetToken!,
        newPassword: "ResetStrongPass!2029",
        confirmPassword: "ResetStrongPass!2029",
        db,
      }),
    ).rejects.toThrow(ValidationError);

    const postReset = await loginMemberWithPassword(anon, {
      identifier: "ananya@example.com",
      password: "ResetStrongPass!2028",
      db,
    });
    expect(postReset.accountId).toBe(reg.accountId);

    // Revoke session
    await revokeOwnSession(
      {
        kind: "member",
        accountId: reg.accountId,
        sessionId: postReset.sessionId,
        requestId: generateId(),
      },
      postReset.sessionId,
      { db },
    );
    const chain = await verifyAuditChain(
      { kind: "system", job: "audit", requestId: generateId() },
      db,
    );
    expect(chain.valid).toBe(true);
  });

  it("enforces brute-force lockout on repeated bad passwords", async () => {
    harness = await createTestDbHarness();
    const db = harness.conn.db;
    const anon = makeAnon();

    await registerMemberAccount(anon, {
      fullName: "Ravi Kumar",
      email: "ravi@example.com",
      phoneRaw: "9811122233",
      password: "StrongUserPass!2026",
      confirmPassword: "StrongUserPass!2026",
      termsAccepted: true,
      db,
    });

    for (let i = 0; i < 4; i++) {
      await expect(
        loginMemberWithPassword(anon, {
          identifier: "ravi@example.com",
          password: "WrongPassword!99",
          db,
        }),
      ).rejects.toThrow(UnauthorizedError);
    }

    await expect(
      loginMemberWithPassword(anon, {
        identifier: "ravi@example.com",
        password: "WrongPassword!99",
        db,
      }),
    ).rejects.toThrow(RateLimitError);
  });

  it("supports one-time mobile OTP signup, subsequent mobile+password login, and Google password setup", async () => {
    harness = await createTestDbHarness();
    const db = harness.conn.db;
    const anon = makeAnon();

    const now = Date.now();
    // 1. New mobile number requests OTP -> verifies -> completes signup with password (no email)
    const otpReq = await requestMobileLoginOtp(anon, { phoneRaw: "9876501234", now, db });
    expect(otpReq.code).toMatch(/^\d{6}$/);

    // Wrong OTP rejected
    await expect(
      verifyMobileLoginOtp(anon, { phoneRaw: "9876501234", code: "000000", now: now + 1000, db }),
    ).rejects.toThrow(UnauthorizedError);

    const verified = await verifyMobileLoginOtp(anon, {
      phoneRaw: "+91 98765 01234",
      code: otpReq.code,
      now: now + 2000,
      db,
    });
    expect(verified.status).toBe("needs_registration");
    if (verified.status !== "needs_registration") throw new Error("Expected needs_registration");

    const completed = await completeMobileOtpSetup(anon, {
      phoneRaw: "9876501234",
      setupToken: verified.setupToken,
      fullName: "Kiran Reddy",
      password: "MobileUserPass!2026",
      confirmPassword: "MobileUserPass!2026",
      termsAccepted: true,
      now: now + 3000,
      db,
    });
    expect(completed.isNewUser).toBe(true);

    // 2. Subsequent login works with mobile number + password (no OTP needed)
    const pwLogin = await loginMemberWithPassword(anon, {
      identifier: "9876501234",
      password: "MobileUserPass!2026",
      now: now + 4000,
      db,
    });
    expect(pwLogin.accountId).toBe(completed.accountId);

    // 3. Subsequent OTP login on same account with password signs in immediately
    const secondOtp = await requestMobileLoginOtp(anon, {
      phoneRaw: "9876501234",
      now: now + 65_000,
      db,
    });
    const signedInByOtp = await verifyMobileLoginOtp(anon, {
      phoneRaw: "9876501234",
      code: secondOtp.code,
      now: now + 66_000,
      db,
    });
    expect(signedInByOtp.status).toBe("signed_in");
    if (signedInByOtp.status !== "signed_in") throw new Error("Expected signed_in");
    expect(signedInByOtp.accountId).toBe(completed.accountId);

    // 4. Google account without initial password can set password in Settings and log in
    const googleUser = await loginOrRegisterMemberWithGoogle(anon, {
      email: "meera.google@example.com",
      fullName: "Meera Nair",
      now,
      db,
    });
    await changeMemberPassword(
      {
        kind: "member",
        accountId: googleUser.accountId,
        sessionId: googleUser.sessionId,
        requestId: generateId(),
      },
      {
        newPassword: "GoogleSetPass!2026",
        confirmPassword: "GoogleSetPass!2026",
        now: now + 1000,
        db,
      },
    );
    const googlePwLogin = await loginMemberWithPassword(anon, {
      identifier: "meera.google@example.com",
      password: "GoogleSetPass!2026",
      now: now + 2000,
      db,
    });
    expect(googlePwLogin.accountId).toBe(googleUser.accountId);
  });
});
