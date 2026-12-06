import crypto from "node:crypto";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import { and, desc, eq, isNull, ne, or } from "drizzle-orm";
import { isAdminEmail } from "@/server/config/admin";
import { getEnv } from "@/server/config/env";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  accounts,
  memberSessions,
  passwordResetTokens,
} from "@/server/db/schema";
import { isPasswordBreached } from "@/server/security/hibp";
import type { SafeFetchOptions } from "@/server/security/ssrf";
import {
  decryptField,
  encryptField,
  generateId,
  generateOpaqueToken,
  hmacKeyedHash,
  normalizePhoneIN,
  phoneLast4,
  sha256Token,
} from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { consumeDurableRateLimit } from "./rateLimit";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
  type AnonymousPrincipal,
  type MemberPrincipal,
  type Principal,
} from "./types";

const ARGON2ID_OPTS = {
  algorithm: 2 as const,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

const DUMMY_ARGON2_HASH =
  "$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

const MEMBER_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MEMBER_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const FIFTEEN_MIN_MS = 15 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function validateUserPasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long";
  }
  if (password.length > 128) {
    return "Password must not exceed 128 characters";
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must include at least one letter and one number";
  }
  return null;
}

function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    throw new ValidationError("Please enter a valid email address");
  }
  return email;
}

export async function registerMemberAccount(
  principal: AnonymousPrincipal,
  input: {
    fullName: string;
    email: string;
    phoneRaw: string;
    password: string;
    confirmPassword: string;
    termsAccepted: boolean;
    previousSessionToken?: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: AppDb;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  accountId: string;
  fullName: string;
}> {
  const env = getEnv();
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const fullName = input.fullName.trim();
  if (fullName.length < 2 || fullName.length > 100) {
    throw new ValidationError("Full name must be between 2 and 100 characters");
  }
  if (!input.termsAccepted) {
    throw new ValidationError("You must accept the Terms and Conditions and Privacy Policy");
  }
  const email = normalizeEmail(input.email);
  if (isAdminEmail(email)) {
    throw new ValidationError("This email address cannot be used for member registration");
  }

  let phoneE164: string;
  try {
    phoneE164 = normalizePhoneIN(input.phoneRaw);
  } catch {
    throw new ValidationError("Please enter a valid 10-digit Indian mobile number (+91)");
  }

  if (input.password !== input.confirmPassword) {
    throw new ValidationError("Passwords do not match");
  }
  const strengthErr = validateUserPasswordStrength(input.password);
  if (strengthErr) {
    throw new ValidationError(strengthErr);
  }
  if (await isPasswordBreached(input.password, input.hibpFetchOptions)) {
    throw new ValidationError("This password has appeared in a known breach; please choose another");
  }

  const ipKey = principal.ipHash.toString("hex");
  consumeDurableRateLimit(
    principal,
    { bucketKey: `register:ip:${ipKey}`, windowMs: HOUR_MS, maxRequests: 15 },
    { now, db },
  );

  const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
  const emailHash = hmacKeyedHash(env.HMAC_PEPPER, email);

  const existing = db
    .select({ id: accounts.id })
    .from(accounts)
    .where(or(eq(accounts.phoneHash, phoneHash), eq(accounts.emailHash, emailHash)))
    .get();
  if (existing) {
    throw new ConflictError("An account with this email or mobile number already exists");
  }

  const passwordHash = await argon2Hash(input.password, ARGON2ID_OPTS);

  return db.transaction(() => {
    const duplicateCheck = db
      .select({ id: accounts.id })
      .from(accounts)
      .where(or(eq(accounts.phoneHash, phoneHash), eq(accounts.emailHash, emailHash)))
      .get();
    if (duplicateCheck) {
      throw new ConflictError("An account with this email or mobile number already exists");
    }

    const accountId = generateId();
    const phoneEnc = encryptField("accounts", "phone_enc", accountId, phoneE164);
    const emailEnc = encryptField("accounts", "email_enc", accountId, email);

    db.insert(accounts)
      .values({
        id: accountId,
        fullName,
        phoneHash,
        phoneEnc,
        phoneLast4: phoneLast4(phoneE164),
        emailHash,
        emailEnc,
        emailVerifiedAt: now,
        passwordHash,
        failedLogins: 0,
        termsAcceptedAt: now,
        preferredLanguage: "en",
        status: "active",
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      })
      .run();

    if (input.previousSessionToken) {
      const prevHash = sha256Token(input.previousSessionToken);
      db.update(memberSessions)
        .set({ revokedAt: now, revokedReason: "rotated_on_register" })
        .where(and(eq(memberSessions.tokenHash, prevHash), isNull(memberSessions.revokedAt)))
        .run();
    }

    const sessionToken = generateOpaqueToken();
    const tokenHash = sha256Token(sessionToken);
    const csrfSecret = crypto.randomBytes(32);
    const sessionId = generateId();

    db.insert(memberSessions)
      .values({
        id: sessionId,
        accountId,
        tokenHash,
        csrfSecret,
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: now + MEMBER_IDLE_TTL_MS,
        absoluteExpiresAt: now + MEMBER_ABSOLUTE_TTL_MS,
        uaSummary: principal.uaSummary.slice(0, 120),
        ipHash: principal.ipHash,
      })
      .run();

    const memberPrincipal: MemberPrincipal = {
      kind: "member",
      accountId,
      sessionId,
      requestId: principal.requestId,
      ipHash: principal.ipHash,
    };

    writeAuditInTx(memberPrincipal, db, {
      action: "member.register",
      entityType: "account",
      entityId: accountId,
      outcome: "success",
    });

    return {
      sessionToken,
      csrfSecret,
      sessionId,
      accountId,
      fullName,
    };
  });
}

export async function loginMemberWithPassword(
  principal: AnonymousPrincipal,
  input: {
    identifier: string;
    password: string;
    previousSessionToken?: string;
    now?: number;
    db?: AppDb;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  accountId: string;
  fullName: string;
}> {
  const env = getEnv();
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const rawIdent = input.identifier.trim();

  if (!rawIdent || !input.password) {
    throw new UnauthorizedError("Invalid email/mobile or password");
  }

  const ipKey = principal.ipHash.toString("hex");
  consumeDurableRateLimit(
    principal,
    { bucketKey: `login:ip:${ipKey}`, windowMs: FIFTEEN_MIN_MS, maxRequests: 25 },
    { now, db },
  );

  // Admin email is strictly separated from member login
  if (isAdminEmail(rawIdent)) {
    await argon2Verify(DUMMY_ARGON2_HASH, input.password).catch(() => false);
    throw new UnauthorizedError("Invalid email/mobile or password");
  }

  let account: typeof accounts.$inferSelect | undefined;
  if (rawIdent.includes("@")) {
    const emailHash = hmacKeyedHash(env.HMAC_PEPPER, rawIdent.toLowerCase());
    account = db.select().from(accounts).where(eq(accounts.emailHash, emailHash)).get();
  } else {
    try {
      const phoneE164 = normalizePhoneIN(rawIdent);
      const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
      account = db.select().from(accounts).where(eq(accounts.phoneHash, phoneHash)).get();
    } catch {
      account = undefined;
    }
  }

  if (!account || !account.passwordHash || account.deletedAt !== null) {
    await argon2Verify(DUMMY_ARGON2_HASH, input.password).catch(() => false);
    writeAuditInTx(principal, db, {
      action: "auth.member_login_failed",
      entityType: "account",
      entityId: "unknown",
      outcome: "failure",
    });
    throw new UnauthorizedError("Invalid email/mobile or password");
  }

  if (account.lockedUntil && account.lockedUntil > now) {
    const retryAfter = Math.ceil((account.lockedUntil - now) / 1000);
    throw new RateLimitError(retryAfter, "Too many failed attempts. Please try again shortly.");
  }

  const valid = await argon2Verify(account.passwordHash, input.password).catch(() => false);
  if (!valid) {
    const nextFailed = account.failedLogins + 1;
    const lockDurationMs =
      nextFailed >= 5 ? Math.min(30, 2 ** (nextFailed - 5)) * 60_000 : 0;
    const lockedUntil = lockDurationMs > 0 ? now + lockDurationMs : null;

    db.update(accounts)
      .set({ failedLogins: nextFailed, lockedUntil, updatedAt: now })
      .where(eq(accounts.id, account.id))
      .run();

    writeAuditInTx(principal, db, {
      action: "auth.member_login_failed",
      entityType: "account",
      entityId: account.id,
      outcome: "failure",
      metadata: { failedLogins: nextFailed },
    });

    if (lockDurationMs > 0) {
      throw new RateLimitError(
        Math.ceil(lockDurationMs / 1000),
        "Too many failed attempts. Please try again shortly.",
      );
    }
    throw new UnauthorizedError("Invalid email/mobile or password");
  }

  if (account.status !== "active") {
    throw new ForbiddenError("Your account is deactivated. Please contact Lifepartner24 support.");
  }

  return db.transaction(() => {
    db.update(accounts)
      .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: now, updatedAt: now })
      .where(eq(accounts.id, account.id))
      .run();

    if (input.previousSessionToken) {
      const prevHash = sha256Token(input.previousSessionToken);
      db.update(memberSessions)
        .set({ revokedAt: now, revokedReason: "rotated_on_login" })
        .where(and(eq(memberSessions.tokenHash, prevHash), isNull(memberSessions.revokedAt)))
        .run();
    }

    const sessionToken = generateOpaqueToken();
    const tokenHash = sha256Token(sessionToken);
    const csrfSecret = crypto.randomBytes(32);
    const sessionId = generateId();

    db.insert(memberSessions)
      .values({
        id: sessionId,
        accountId: account.id,
        tokenHash,
        csrfSecret,
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: now + MEMBER_IDLE_TTL_MS,
        absoluteExpiresAt: now + MEMBER_ABSOLUTE_TTL_MS,
        uaSummary: principal.uaSummary.slice(0, 120),
        ipHash: principal.ipHash,
      })
      .run();

    const memberPrincipal: MemberPrincipal = {
      kind: "member",
      accountId: account.id,
      sessionId,
      requestId: principal.requestId,
      ipHash: principal.ipHash,
    };

    writeAuditInTx(memberPrincipal, db, {
      action: "member.login",
      entityType: "account",
      entityId: account.id,
      outcome: "success",
    });

    return {
      sessionToken,
      csrfSecret,
      sessionId,
      accountId: account.id,
      fullName: account.fullName,
    };
  });
}

export async function changeMemberPassword(
  principal: MemberPrincipal,
  input: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: AppDb;
  },
): Promise<void> {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  if (input.newPassword !== input.confirmPassword) {
    throw new ValidationError("New passwords do not match");
  }
  const strengthErr = validateUserPasswordStrength(input.newPassword);
  if (strengthErr) {
    throw new ValidationError(strengthErr);
  }

  const acct = db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, principal.accountId), isNull(accounts.deletedAt)))
    .get();
  if (!acct || !acct.passwordHash) {
    throw new NotFoundError("Account not found");
  }

  const ok = await argon2Verify(acct.passwordHash, input.currentPassword).catch(() => false);
  if (!ok) {
    throw new UnauthorizedError("Current password is incorrect");
  }
  if (await isPasswordBreached(input.newPassword, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; please choose another");
  }

  const nextHash = await argon2Hash(input.newPassword, ARGON2ID_OPTS);

  db.transaction(() => {
    db.update(accounts)
      .set({ passwordHash: nextHash, updatedAt: now })
      .where(eq(accounts.id, principal.accountId))
      .run();

    // Revoke other active sessions on password change
    db.update(memberSessions)
      .set({ revokedAt: now, revokedReason: "password_changed" })
      .where(
        and(
          eq(memberSessions.accountId, principal.accountId),
          ne(memberSessions.id, principal.sessionId),
          isNull(memberSessions.revokedAt),
        ),
      )
      .run();

    writeAuditInTx(principal, db, {
      action: "member.password_changed",
      entityType: "account",
      entityId: principal.accountId,
      outcome: "success",
    });
  });
}

export function requestMemberPasswordReset(
  principal: AnonymousPrincipal,
  input: { email: string; now?: number; db?: AppDb },
): { resetToken: string | null; recipientEmail: string | null; expiresAt: number | null } {
  const env = getEnv();
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const cleanEmail = normalizeEmail(input.email);
  const ipKey = principal.ipHash.toString("hex");
  consumeDurableRateLimit(
    principal,
    { bucketKey: `pwreset:ip:${ipKey}`, windowMs: HOUR_MS, maxRequests: 10 },
    { now, db },
  );

  // Admin account does NOT have Forgot Password
  if (isAdminEmail(cleanEmail)) {
    return { resetToken: null, recipientEmail: null, expiresAt: null };
  }

  const emailHash = hmacKeyedHash(env.HMAC_PEPPER, cleanEmail);
  const acct = db
    .select({ id: accounts.id, status: accounts.status, deletedAt: accounts.deletedAt })
    .from(accounts)
    .where(eq(accounts.emailHash, emailHash))
    .get();

  if (!acct || acct.status !== "active" || acct.deletedAt !== null) {
    return { resetToken: null, recipientEmail: null, expiresAt: null };
  }

  consumeDurableRateLimit(
    principal,
    { bucketKey: `pwreset:acct:${acct.id}`, windowMs: HOUR_MS, maxRequests: 5 },
    { now, db },
  );

  const resetToken = generateOpaqueToken();
  const tokenHash = sha256Token(resetToken);
  const expiresAt = now + RESET_TOKEN_TTL_MS;

  db.transaction(() => {
    db.insert(passwordResetTokens)
      .values({
        id: generateId(),
        accountId: acct.id,
        tokenHash,
        expiresAt,
        createdAt: now,
      })
      .run();

    writeAuditInTx(principal, db, {
      action: "member.password_reset_requested",
      entityType: "account",
      entityId: acct.id,
      outcome: "success",
    });
  });

  return { resetToken, recipientEmail: cleanEmail, expiresAt };
}

export async function resetMemberPasswordWithToken(
  principal: AnonymousPrincipal,
  input: {
    token: string;
    newPassword: string;
    confirmPassword: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: AppDb;
  },
): Promise<{ accountId: string }> {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  if (input.newPassword !== input.confirmPassword) {
    throw new ValidationError("Passwords do not match");
  }
  const strengthErr = validateUserPasswordStrength(input.newPassword);
  if (strengthErr) {
    throw new ValidationError(strengthErr);
  }

  const tokenHash = sha256Token(input.token.trim());
  const row = db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .get();

  if (!row || row.consumedAt !== null || row.expiresAt <= now) {
    throw new ValidationError("This password reset link is invalid or has expired");
  }

  if (await isPasswordBreached(input.newPassword, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; please choose another");
  }

  const nextHash = await argon2Hash(input.newPassword, ARGON2ID_OPTS);

  db.transaction(() => {
    db.update(passwordResetTokens)
      .set({ consumedAt: now })
      .where(eq(passwordResetTokens.id, row.id))
      .run();

    db.update(accounts)
      .set({
        passwordHash: nextHash,
        failedLogins: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(accounts.id, row.accountId))
      .run();

    db.update(memberSessions)
      .set({ revokedAt: now, revokedReason: "password_reset" })
      .where(and(eq(memberSessions.accountId, row.accountId), isNull(memberSessions.revokedAt)))
      .run();

    writeAuditInTx(principal, db, {
      action: "member.password_reset_completed",
      entityType: "account",
      entityId: row.accountId,
      outcome: "success",
    });
  });

  return { accountId: row.accountId };
}

export function lookupMemberSession(
  _principal: Principal,
  rawToken: string,
  options: { now?: number; db?: AppDb } = {},
): {
  principal: MemberPrincipal;
  csrfSecret: Buffer;
} | null {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const tokenHash = sha256Token(rawToken);

  const row = db
    .select({
      session: memberSessions,
      accountStatus: accounts.status,
      deletedAt: accounts.deletedAt,
    })
    .from(memberSessions)
    .innerJoin(accounts, eq(memberSessions.accountId, accounts.id))
    .where(eq(memberSessions.tokenHash, tokenHash))
    .get();

  if (!row) return null;
  const { session, accountStatus, deletedAt } = row;
  if (
    accountStatus !== "active" ||
    deletedAt !== null ||
    session.revokedAt !== null ||
    session.idleExpiresAt <= now ||
    session.absoluteExpiresAt <= now
  ) {
    return null;
  }

  db.update(memberSessions)
    .set({
      lastSeenAt: now,
      idleExpiresAt: Math.min(session.absoluteExpiresAt, now + MEMBER_IDLE_TTL_MS),
    })
    .where(eq(memberSessions.id, session.id))
    .run();

  return {
    principal: {
      kind: "member",
      accountId: session.accountId,
      sessionId: session.id,
      requestId: _principal.requestId,
    },
    csrfSecret: session.csrfSecret,
  };
}

export function listOwnSessions(
  principal: MemberPrincipal,
  options: { db?: AppDb } = {},
): Array<{
  id: string;
  uaSummary: string;
  createdAt: number;
  lastSeenAt: number;
  isCurrent: boolean;
}> {
  const db = options.db ?? getDbConnection().db;
  const rows = db
    .select({
      id: memberSessions.id,
      uaSummary: memberSessions.uaSummary,
      createdAt: memberSessions.createdAt,
      lastSeenAt: memberSessions.lastSeenAt,
    })
    .from(memberSessions)
    .where(and(eq(memberSessions.accountId, principal.accountId), isNull(memberSessions.revokedAt)))
    .orderBy(desc(memberSessions.lastSeenAt))
    .all();

  return rows.map((r) => ({
    ...r,
    isCurrent: r.id === principal.sessionId,
  }));
}

export function revokeOwnSession(
  principal: MemberPrincipal,
  targetSessionId: string,
  options: { db?: AppDb; now?: number } = {},
): void {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const res = db
    .update(memberSessions)
    .set({ revokedAt: now, revokedReason: "member_revoked" })
    .where(
      and(
        eq(memberSessions.id, targetSessionId),
        eq(memberSessions.accountId, principal.accountId),
        isNull(memberSessions.revokedAt),
      ),
    )
    .run();

  if (res.changes === 0) {
    throw new NotFoundError("Session not found");
  }
}

export function getOwnAccountSummary(
  principal: MemberPrincipal,
  options: { db?: AppDb } = {},
): {
  id: string;
  fullName: string;
  email: string | null;
  phoneMasked: string;
  phoneLast4: string;
  phoneE164: string;
  emailVerifiedAt: number | null;
  preferredLanguage: string;
} {
  const db = options.db ?? getDbConnection().db;
  const row = db.select().from(accounts).where(eq(accounts.id, principal.accountId)).get();
  if (!row || row.deletedAt !== null) {
    throw new NotFoundError("Account not found");
  }
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.emailEnc ? decryptField("accounts", "email_enc", row.id, row.emailEnc) : null,
    phoneMasked: `•••• ${row.phoneLast4}`,
    phoneLast4: row.phoneLast4,
    phoneE164: decryptField("accounts", "phone_enc", row.id, row.phoneEnc),
    emailVerifiedAt: row.emailVerifiedAt ?? null,
    preferredLanguage: row.preferredLanguage,
  };
}

export function updateOwnAccountSettings(
  principal: MemberPrincipal,
  input: {
    fullName?: string;
    preferredLanguage?: "en" | "te" | "hi";
    now?: number;
    db?: AppDb;
  },
): { fullName: string; preferredLanguage: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const existing = db.select().from(accounts).where(eq(accounts.id, principal.accountId)).get();
  if (!existing || existing.deletedAt !== null) {
    throw new NotFoundError("Account not found");
  }

  const nextName = input.fullName !== undefined ? input.fullName.trim() : existing.fullName;
  if (nextName.length < 2 || nextName.length > 100) {
    throw new ValidationError("Full name must be between 2 and 100 characters");
  }
  const nextLang = input.preferredLanguage ?? existing.preferredLanguage;

  db.transaction(() => {
    db.update(accounts)
      .set({ fullName: nextName, preferredLanguage: nextLang, updatedAt: now })
      .where(eq(accounts.id, principal.accountId))
      .run();

    writeAuditInTx(principal, db, {
      action: "member.account_updated",
      entityType: "account",
      entityId: principal.accountId,
      outcome: "success",
    });
  });

  return { fullName: nextName, preferredLanguage: nextLang };
}
