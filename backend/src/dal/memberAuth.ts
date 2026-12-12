import crypto from "node:crypto";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import type { Db } from "mongodb";
import { isAdminEmail } from "@/config/admin";
import { getEnv } from "@/config/env";
import { asBuffer, getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { AccountDoc } from "@/db/types";
import { isPasswordBreached } from "@/security/hibp";
import type { SafeFetchOptions } from "@/security/ssrf";
import {
  decryptField,
  encryptField,
  generateId,
  generateOpaqueToken,
  hmacKeyedHash,
  normalizePhoneIN,
  phoneLast4,
  sha256Token,
  timingSafeEqualBuffers,
} from "@/services/crypto";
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
const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_SETUP_TTL_MS = 15 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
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
    db?: Db;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  accountId: string;
  fullName: string;
}> {
  const env = getEnv();
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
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

  const ipKey = principal.ipHash.toString("hex");
  await consumeDurableRateLimit(
    principal,
    { bucketKey: `register:ip:${ipKey}`, windowMs: HOUR_MS, maxRequests: 15 },
    { now, db },
  );

  const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
  const emailHash = hmacKeyedHash(env.HMAC_PEPPER, email);

  const existing = await cols.accounts.findOne(
    { $or: [{ phoneHash }, { emailHash }] },
    { projection: { id: 1 } },
  );
  if (existing) {
    throw new ConflictError("An account with this email or mobile number already exists");
  }

  const passwordHash = await argon2Hash(input.password, ARGON2ID_OPTS);

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const duplicateCheck = await txCols.accounts.findOne(
      { $or: [{ phoneHash }, { emailHash }] },
      { projection: { id: 1 } },
    );
    if (duplicateCheck) {
      throw new ConflictError("An account with this email or mobile number already exists");
    }

    const accountId = generateId();
    const phoneEnc = encryptField("accounts", "phone_enc", accountId, phoneE164);
    const emailEnc = encryptField("accounts", "email_enc", accountId, email);

    await txCols.accounts.insertOne({
      _id: accountId,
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
      lockedUntil: null,
      termsAcceptedAt: now,
      preferredLanguage: "en",
      status: "active",
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      deletedAt: null,
    });

    if (input.previousSessionToken) {
      const prevHash = sha256Token(input.previousSessionToken);
      await txCols.memberSessions.updateOne(
        { tokenHash: prevHash, revokedAt: null },
        { $set: { revokedAt: now, revokedReason: "rotated_on_register" } },
      );
    }

    const sessionToken = generateOpaqueToken();
    const tokenHash = sha256Token(sessionToken);
    const csrfSecret = crypto.randomBytes(32);
    const sessionId = generateId();

    await txCols.memberSessions.insertOne({
      _id: sessionId,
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
      revokedAt: null,
      revokedReason: null,
    });

    const memberPrincipal: MemberPrincipal = {
      kind: "member",
      accountId,
      sessionId,
      requestId: principal.requestId,
      ipHash: principal.ipHash,
    };

    await writeAuditInTx(memberPrincipal, txDb, {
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
  }, db);
}

export async function loginMemberWithPassword(
  principal: AnonymousPrincipal,
  input: {
    identifier: string;
    password: string;
    previousSessionToken?: string;
    now?: number;
    db?: Db;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  accountId: string;
  fullName: string;
}> {
  const env = getEnv();
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  const rawIdent = input.identifier.trim();

  if (!rawIdent || !input.password) {
    throw new UnauthorizedError("Invalid email/mobile or password");
  }

  const ipKey = principal.ipHash.toString("hex");
  await consumeDurableRateLimit(
    principal,
    { bucketKey: `login:ip:${ipKey}`, windowMs: FIFTEEN_MIN_MS, maxRequests: 25 },
    { now, db },
  );

  if (isAdminEmail(rawIdent)) {
    await argon2Verify(DUMMY_ARGON2_HASH, input.password).catch(() => false);
    throw new UnauthorizedError("Invalid email/mobile or password");
  }

  let account: AccountDoc | null = null;
  if (rawIdent.includes("@")) {
    const emailHash = hmacKeyedHash(env.HMAC_PEPPER, rawIdent.toLowerCase());
    account = await cols.accounts.findOne({ emailHash, deletedAt: null });
  } else {
    try {
      const phoneE164 = normalizePhoneIN(rawIdent);
      const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
      account = await cols.accounts.findOne({ phoneHash, deletedAt: null });
    } catch {
      account = null;
    }
  }

  if (!account || account.deletedAt !== null) {
    await argon2Verify(DUMMY_ARGON2_HASH, input.password).catch(() => false);
    await writeAuditInTx(principal, db, {
      action: "auth.member_login_failed",
      entityType: "account",
      entityId: "unknown",
      outcome: "failure",
    });
    throw new UnauthorizedError("Invalid email/mobile or password");
  }

  if (!account.passwordHash) {
    await argon2Verify(DUMMY_ARGON2_HASH, input.password).catch(() => false);
    throw new UnauthorizedError(
      "This account does not have a password yet. Sign in with Google or use Login with Mobile Number to set one.",
    );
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

    await cols.accounts.updateOne(
      { id: account.id },
      { $set: { failedLogins: nextFailed, lockedUntil, updatedAt: now } },
    );

    await writeAuditInTx(principal, db, {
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

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.accounts.updateOne(
      { id: account.id },
      { $set: { failedLogins: 0, lockedUntil: null, lastLoginAt: now, updatedAt: now } },
    );

    if (input.previousSessionToken) {
      const prevHash = sha256Token(input.previousSessionToken);
      await txCols.memberSessions.updateOne(
        { tokenHash: prevHash, revokedAt: null },
        { $set: { revokedAt: now, revokedReason: "rotated_on_login" } },
      );
    }

    const sessionToken = generateOpaqueToken();
    const tokenHash = sha256Token(sessionToken);
    const csrfSecret = crypto.randomBytes(32);
    const sessionId = generateId();

    await txCols.memberSessions.insertOne({
      _id: sessionId,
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
      revokedAt: null,
      revokedReason: null,
    });

    const memberPrincipal: MemberPrincipal = {
      kind: "member",
      accountId: account.id,
      sessionId,
      requestId: principal.requestId,
      ipHash: principal.ipHash,
    };

    await writeAuditInTx(memberPrincipal, txDb, {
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
  }, db);
}

export async function changeMemberPassword(
  principal: MemberPrincipal,
  input: {
    currentPassword?: string;
    newPassword: string;
    confirmPassword: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  if (input.newPassword !== input.confirmPassword) {
    throw new ValidationError("New passwords do not match");
  }
  const strengthErr = validateUserPasswordStrength(input.newPassword);
  if (strengthErr) {
    throw new ValidationError(strengthErr);
  }

  const acct = await cols.accounts.findOne({ id: principal.accountId, deletedAt: null });
  if (!acct) {
    throw new NotFoundError("Account not found");
  }

  const hadPassword = Boolean(acct.passwordHash);
  if (acct.passwordHash) {
    if (!input.currentPassword) {
      throw new UnauthorizedError("Current password is required");
    }
    const ok = await argon2Verify(acct.passwordHash, input.currentPassword).catch(() => false);
    if (!ok) {
      throw new UnauthorizedError("Current password is incorrect");
    }
  }
  if (await isPasswordBreached(input.newPassword, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; please choose another");
  }

  const nextHash = await argon2Hash(input.newPassword, ARGON2ID_OPTS);

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.accounts.updateOne(
      { id: principal.accountId },
      { $set: { passwordHash: nextHash, updatedAt: now } },
    );

    await txCols.memberSessions.updateMany(
      {
        accountId: principal.accountId,
        id: { $ne: principal.sessionId },
        revokedAt: null,
      },
      { $set: { revokedAt: now, revokedReason: "password_changed" } },
    );

    await writeAuditInTx(principal, txDb, {
      action: hadPassword ? "member.password_changed" : "member.password_set",
      entityType: "account",
      entityId: principal.accountId,
      outcome: "success",
    });
  }, db);
}

export async function requestMemberPasswordReset(
  principal: AnonymousPrincipal,
  input: { email: string; now?: number; db?: Db },
): Promise<{ resetToken: string | null; recipientEmail: string | null; expiresAt: number | null }> {
  const env = getEnv();
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const cleanEmail = normalizeEmail(input.email);
  const ipKey = principal.ipHash.toString("hex");
  await consumeDurableRateLimit(
    principal,
    { bucketKey: `pwreset:ip:${ipKey}`, windowMs: HOUR_MS, maxRequests: 10 },
    { now, db },
  );

  if (isAdminEmail(cleanEmail)) {
    return { resetToken: null, recipientEmail: null, expiresAt: null };
  }

  const emailHash = hmacKeyedHash(env.HMAC_PEPPER, cleanEmail);
  const acct = await cols.accounts.findOne(
    { emailHash },
    { projection: { id: 1, status: 1, deletedAt: 1 } },
  );

  if (!acct || acct.status !== "active" || acct.deletedAt !== null) {
    return { resetToken: null, recipientEmail: null, expiresAt: null };
  }

  await consumeDurableRateLimit(
    principal,
    { bucketKey: `pwreset:acct:${acct.id}`, windowMs: HOUR_MS, maxRequests: 5 },
    { now, db },
  );

  const resetToken = generateOpaqueToken();
  const tokenHash = sha256Token(resetToken);
  const expiresAt = now + RESET_TOKEN_TTL_MS;
  const tokenId = generateId();

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.passwordResetTokens.insertOne({
      _id: tokenId,
      id: tokenId,
      accountId: acct.id,
      tokenHash,
      expiresAt,
      consumedAt: null,
      createdAt: now,
    });

    await writeAuditInTx(principal, txDb, {
      action: "member.password_reset_requested",
      entityType: "account",
      entityId: acct.id,
      outcome: "success",
    });
  }, db);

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
    db?: Db;
  },
): Promise<{ accountId: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  if (input.newPassword !== input.confirmPassword) {
    throw new ValidationError("Passwords do not match");
  }
  const strengthErr = validateUserPasswordStrength(input.newPassword);
  if (strengthErr) {
    throw new ValidationError(strengthErr);
  }

  const tokenHash = sha256Token(input.token.trim());
  const row = await cols.passwordResetTokens.findOne({ tokenHash });

  if (!row || row.consumedAt !== null || row.expiresAt <= now) {
    throw new ValidationError("This password reset link is invalid or has expired");
  }

  if (await isPasswordBreached(input.newPassword, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; please choose another");
  }

  const nextHash = await argon2Hash(input.newPassword, ARGON2ID_OPTS);

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.passwordResetTokens.updateOne(
      { id: row.id },
      { $set: { consumedAt: now } },
    );

    await txCols.accounts.updateOne(
      { id: row.accountId },
      {
        $set: {
          passwordHash: nextHash,
          failedLogins: 0,
          lockedUntil: null,
          updatedAt: now,
        },
      },
    );

    await txCols.memberSessions.updateMany(
      { accountId: row.accountId, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "password_reset" } },
    );

    await writeAuditInTx(principal, txDb, {
      action: "member.password_reset_completed",
      entityType: "account",
      entityId: row.accountId,
      outcome: "success",
    });
  }, db);

  return { accountId: row.accountId };
}

export async function lookupMemberSession(
  principal: Principal,
  rawToken: string,
  options: { now?: number; db?: Db } = {},
): Promise<{
  principal: MemberPrincipal;
  csrfSecret: Buffer;
} | null> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  const tokenHash = sha256Token(rawToken);

  const session = await cols.memberSessions.findOne({ tokenHash });
  if (!session) return null;

  const account = await cols.accounts.findOne(
    { id: session.accountId },
    { projection: { status: 1, deletedAt: 1 } },
  );
  if (!account) return null;

  if (
    account.status !== "active" ||
    account.deletedAt !== null ||
    session.revokedAt !== null ||
    session.idleExpiresAt <= now ||
    session.absoluteExpiresAt <= now
  ) {
    return null;
  }

  if (now - session.lastSeenAt >= SESSION_TOUCH_INTERVAL_MS) {
    await cols.memberSessions.updateOne(
      { id: session.id },
      {
        $set: {
          lastSeenAt: now,
          idleExpiresAt: Math.min(session.absoluteExpiresAt, now + MEMBER_IDLE_TTL_MS),
        },
      },
    );
  }

  return {
    principal: {
      kind: "member",
      accountId: session.accountId,
      sessionId: session.id,
      requestId: principal.requestId,
    },
    csrfSecret: asBuffer(session.csrfSecret),
  };
}

export async function listOwnSessions(
  principal: MemberPrincipal,
  options: { db?: Db } = {},
): Promise<
  Array<{
    id: string;
    uaSummary: string;
    createdAt: number;
    lastSeenAt: number;
    isCurrent: boolean;
  }>
> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const rows = await cols.memberSessions.findAll(
    { accountId: principal.accountId, revokedAt: null },
    {
      sort: { lastSeenAt: -1 },
      projection: { _id: 0, id: 1, uaSummary: 1, createdAt: 1, lastSeenAt: 1 },
    },
  );

  return rows.map((r) => ({
    id: r.id,
    uaSummary: r.uaSummary,
    createdAt: r.createdAt,
    lastSeenAt: r.lastSeenAt,
    isCurrent: r.id === principal.sessionId,
  }));
}

export async function revokeOwnSession(
  principal: MemberPrincipal,
  targetSessionId: string,
  options: { db?: Db; now?: number } = {},
): Promise<void> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  const res = await cols.memberSessions.updateOne(
    { id: targetSessionId, accountId: principal.accountId, revokedAt: null },
    { $set: { revokedAt: now, revokedReason: "member_revoked" } },
  );

  if (res.matchedCount === 0) {
    throw new NotFoundError("Session not found");
  }
}

export async function getOwnAccountSummary(
  principal: MemberPrincipal,
  options: { db?: Db } = {},
): Promise<{
  id: string;
  fullName: string;
  email: string | null;
  phoneMasked: string;
  phoneLast4: string;
  phoneE164: string;
  emailVerifiedAt: number | null;
  preferredLanguage: string;
  hasPassword: boolean;
}> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const row = await cols.accounts.findOne({ id: principal.accountId });
  if (!row || row.deletedAt !== null) {
    throw new NotFoundError("Account not found");
  }
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.emailEnc ? decryptField("accounts", "email_enc", row.id, asBuffer(row.emailEnc)) : null,
    phoneMasked: `•••• ${row.phoneLast4}`,
    phoneLast4: row.phoneLast4,
    phoneE164: decryptField("accounts", "phone_enc", row.id, asBuffer(row.phoneEnc)),
    emailVerifiedAt: row.emailVerifiedAt ?? null,
    preferredLanguage: row.preferredLanguage,
    hasPassword: Boolean(row.passwordHash),
  };
}

export async function updateOwnAccountSettings(
  principal: MemberPrincipal,
  input: {
    fullName?: string;
    preferredLanguage?: "en" | "te" | "hi";
    now?: number;
    db?: Db;
  },
): Promise<{ fullName: string; preferredLanguage: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const existing = await cols.accounts.findOne({ id: principal.accountId });
  if (!existing || existing.deletedAt !== null) {
    throw new NotFoundError("Account not found");
  }

  const nextName = input.fullName !== undefined ? input.fullName.trim() : existing.fullName;
  if (nextName.length < 2 || nextName.length > 100) {
    throw new ValidationError("Full name must be between 2 and 100 characters");
  }
  const nextLang = input.preferredLanguage ?? existing.preferredLanguage;

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.accounts.updateOne(
      { id: principal.accountId },
      { $set: { fullName: nextName, preferredLanguage: nextLang, updatedAt: now } },
    );

    await writeAuditInTx(principal, txDb, {
      action: "member.account_updated",
      entityType: "account",
      entityId: principal.accountId,
      outcome: "success",
    });
  }, db);

  return { fullName: nextName, preferredLanguage: nextLang };
}

export async function loginOrRegisterMemberWithGoogle(
  principal: AnonymousPrincipal,
  input: {
    email: string;
    fullName: string;
    previousSessionToken?: string;
    now?: number;
    db?: Db;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  accountId: string;
  fullName: string;
  isNewUser: boolean;
  needsPhone: boolean;
}> {
  const env = getEnv();
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new ValidationError("Google account did not return a valid email address");
  }
  if (isAdminEmail(email)) {
    throw new ForbiddenError("Staff accounts must sign in through the Admin portal");
  }

  const rawName = input.fullName.trim();
  const fallbackName = email.split("@")[0]?.slice(0, 60) || "Member";
  const fullName =
    rawName.length >= 2 ? rawName.slice(0, 100) : fallbackName.padEnd(2, " ").slice(0, 100);

  const emailHash = hmacKeyedHash(env.HMAC_PEPPER, email);

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const existing = await txCols.accounts.findOne({ emailHash, deletedAt: null });

    if (existing) {
      if (existing.status !== "active") {
        throw new ForbiddenError("Account is not active");
      }

      await txCols.accounts.updateOne(
        { id: existing.id },
        {
          $set: {
            lastLoginAt: now,
            updatedAt: now,
            emailVerifiedAt: existing.emailVerifiedAt ?? now,
          },
        },
      );

      if (input.previousSessionToken) {
        const prevHash = sha256Token(input.previousSessionToken);
        await txCols.memberSessions.updateOne(
          { tokenHash: prevHash, revokedAt: null },
          { $set: { revokedAt: now, revokedReason: "rotated_on_login" } },
        );
      }

      const sessionToken = generateOpaqueToken();
      const tokenHash = sha256Token(sessionToken);
      const csrfSecret = crypto.randomBytes(32);
      const sessionId = generateId();

      await txCols.memberSessions.insertOne({
        _id: sessionId,
        id: sessionId,
        accountId: existing.id,
        tokenHash,
        csrfSecret,
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: now + MEMBER_IDLE_TTL_MS,
        absoluteExpiresAt: now + MEMBER_ABSOLUTE_TTL_MS,
        uaSummary: principal.uaSummary.slice(0, 120),
        ipHash: principal.ipHash,
        revokedAt: null,
        revokedReason: null,
      });

      const memberPrincipal: MemberPrincipal = {
        kind: "member",
        accountId: existing.id,
        sessionId,
        requestId: principal.requestId,
        ipHash: principal.ipHash,
      };
      await writeAuditInTx(memberPrincipal, txDb, {
        action: "member.login_google",
        entityType: "account",
        entityId: existing.id,
        outcome: "success",
      });

      return {
        sessionToken,
        csrfSecret,
        sessionId,
        accountId: existing.id,
        fullName: existing.fullName,
        isNewUser: false,
        needsPhone: existing.phoneLast4 === "----",
      };
    }

    const accountId = generateId();
    const syntheticPhone = `pending-google-${accountId}`;
    const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, syntheticPhone);
    const phoneEnc = encryptField("accounts", "phone_enc", accountId, syntheticPhone);
    const emailEnc = encryptField("accounts", "email_enc", accountId, email);

    await txCols.accounts.insertOne({
      _id: accountId,
      id: accountId,
      fullName,
      phoneHash,
      phoneEnc,
      phoneLast4: "----",
      emailHash,
      emailEnc,
      emailVerifiedAt: now,
      passwordHash: null,
      failedLogins: 0,
      lockedUntil: null,
      termsAcceptedAt: now,
      preferredLanguage: "en",
      status: "active",
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      deletedAt: null,
    });

    if (input.previousSessionToken) {
      const prevHash = sha256Token(input.previousSessionToken);
      await txCols.memberSessions.updateOne(
        { tokenHash: prevHash, revokedAt: null },
        { $set: { revokedAt: now, revokedReason: "rotated_on_register" } },
      );
    }

    const sessionToken = generateOpaqueToken();
    const tokenHash = sha256Token(sessionToken);
    const csrfSecret = crypto.randomBytes(32);
    const sessionId = generateId();

    await txCols.memberSessions.insertOne({
      _id: sessionId,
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
      revokedAt: null,
      revokedReason: null,
    });

    const memberPrincipal: MemberPrincipal = {
      kind: "member",
      accountId,
      sessionId,
      requestId: principal.requestId,
      ipHash: principal.ipHash,
    };
    await writeAuditInTx(memberPrincipal, txDb, {
      action: "member.register_google",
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
      isNewUser: true,
      needsPhone: true,
    };
  }, db);
}

const MOBILE_OTP_PURPOSE = "member_mobile_login";
const MOBILE_SETUP_PURPOSE = "member_mobile_setup";

async function issueMemberSessionInTx(
  txDb: Db,
  principal: AnonymousPrincipal,
  input: {
    accountId: string;
    fullName: string;
    previousSessionToken?: string;
    auditAction: string;
    now: number;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  accountId: string;
  fullName: string;
}> {
  const txCols = getCollections(txDb);
  const { now } = input;

  if (input.previousSessionToken) {
    const prevHash = sha256Token(input.previousSessionToken);
    await txCols.memberSessions.updateOne(
      { tokenHash: prevHash, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "rotated_on_login" } },
    );
  }

  const sessionToken = generateOpaqueToken();
  const tokenHash = sha256Token(sessionToken);
  const csrfSecret = crypto.randomBytes(32);
  const sessionId = generateId();

  await txCols.memberSessions.insertOne({
    _id: sessionId,
    id: sessionId,
    accountId: input.accountId,
    tokenHash,
    csrfSecret,
    createdAt: now,
    lastSeenAt: now,
    idleExpiresAt: now + MEMBER_IDLE_TTL_MS,
    absoluteExpiresAt: now + MEMBER_ABSOLUTE_TTL_MS,
    uaSummary: principal.uaSummary.slice(0, 120),
    ipHash: principal.ipHash,
    revokedAt: null,
    revokedReason: null,
  });

  const memberPrincipal: MemberPrincipal = {
    kind: "member",
    accountId: input.accountId,
    sessionId,
    requestId: principal.requestId,
    ipHash: principal.ipHash,
  };
  await writeAuditInTx(memberPrincipal, txDb, {
    action: input.auditAction,
    entityType: "account",
    entityId: input.accountId,
    outcome: "success",
  });

  return {
    sessionToken,
    csrfSecret,
    sessionId,
    accountId: input.accountId,
    fullName: input.fullName,
  };
}

export async function requestMobileLoginOtp(
  principal: AnonymousPrincipal,
  input: {
    phoneRaw: string;
    now?: number;
    db?: Db;
  },
): Promise<{
  phoneE164: string;
  code: string;
  expiresAt: number;
  resendAfterSeconds: number;
}> {
  const env = getEnv();
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  let phoneE164: string;
  try {
    phoneE164 = normalizePhoneIN(input.phoneRaw);
  } catch {
    throw new ValidationError("Please enter a valid 10-digit Indian mobile number (+91)");
  }

  const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
  const phoneHex = phoneHash.toString("hex");
  const ipKey = principal.ipHash.toString("hex");

  await consumeDurableRateLimit(
    principal,
    { bucketKey: `otp:req:ip:${ipKey}`, windowMs: FIFTEEN_MIN_MS, maxRequests: 10 },
    { now, db },
  );
  await consumeDurableRateLimit(
    principal,
    { bucketKey: `otp:req:phone:${phoneHex}`, windowMs: FIFTEEN_MIN_MS, maxRequests: 4 },
    { now, db },
  );
  await consumeDurableRateLimit(
    principal,
    { bucketKey: "otp:budget:daily", windowMs: DAY_MS, maxRequests: env.SMS_DAILY_BUDGET },
    { now, db },
  );

  const latest = await cols.otpChallenges.findOne(
    { phoneHash, purpose: MOBILE_OTP_PURPOSE },
    { sort: { createdAt: -1 } },
  );
  if (latest && now - latest.createdAt < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - latest.createdAt)) / 1000));
    throw new RateLimitError(waitSec, `Please wait ${waitSec} seconds before requesting another OTP.`);
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHmac = hmacKeyedHash(env.OTP_HMAC_KEY, `${phoneHex}:${MOBILE_OTP_PURPOSE}:${code}`);
  const expiresAt = now + OTP_TTL_MS;
  const challengeId = generateId();

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.otpChallenges.updateMany(
      { phoneHash, purpose: MOBILE_OTP_PURPOSE, consumedAt: null },
      { $set: { consumedAt: now } },
    );
    await txCols.otpChallenges.insertOne({
      _id: challengeId,
      id: challengeId,
      phoneHash,
      purpose: MOBILE_OTP_PURPOSE,
      codeHmac,
      attempts: 0,
      maxAttempts: 5,
      expiresAt,
      consumedAt: null,
      createdAt: now,
      ipHash: principal.ipHash,
    });
    await writeAuditInTx(principal, txDb, {
      action: "auth.mobile_otp_requested",
      entityType: "otp_challenge",
      entityId: challengeId,
      outcome: "success",
      metadata: { phoneLast4: phoneLast4(phoneE164) },
    });
  }, db);

  return {
    phoneE164,
    code,
    expiresAt,
    resendAfterSeconds: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

export async function verifyMobileLoginOtp(
  principal: AnonymousPrincipal,
  input: {
    phoneRaw: string;
    code: string;
    previousSessionToken?: string;
    now?: number;
    db?: Db;
  },
): Promise<
  | {
      status: "signed_in";
      sessionToken: string;
      csrfSecret: Buffer;
      sessionId: string;
      accountId: string;
      fullName: string;
    }
  | {
      status: "needs_password";
      setupToken: string;
      fullName: string;
    }
  | {
      status: "needs_registration";
      setupToken: string;
    }
> {
  const env = getEnv();
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  let phoneE164: string;
  try {
    phoneE164 = normalizePhoneIN(input.phoneRaw);
  } catch {
    throw new ValidationError("Please enter a valid 10-digit Indian mobile number (+91)");
  }

  const cleanCode = input.code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new ValidationError("Please enter the 6-digit OTP code");
  }

  const ipKey = principal.ipHash.toString("hex");
  await consumeDurableRateLimit(
    principal,
    { bucketKey: `otp:verify:ip:${ipKey}`, windowMs: FIFTEEN_MIN_MS, maxRequests: 20 },
    { now, db },
  );

  const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
  const phoneHex = phoneHash.toString("hex");

  const challenge = await cols.otpChallenges.findOne(
    { phoneHash, purpose: MOBILE_OTP_PURPOSE, consumedAt: null },
    { sort: { createdAt: -1 } },
  );
  if (!challenge || challenge.expiresAt <= now) {
    throw new UnauthorizedError("OTP has expired or is invalid. Please request a new code.");
  }
  if (challenge.attempts >= challenge.maxAttempts) {
    throw new RateLimitError(300, "Too many incorrect OTP attempts. Please request a new OTP.");
  }

  const expectedHmac = hmacKeyedHash(env.OTP_HMAC_KEY, `${phoneHex}:${MOBILE_OTP_PURPOSE}:${cleanCode}`);
  if (!timingSafeEqualBuffers(asBuffer(challenge.codeHmac), expectedHmac)) {
    const nextAttempts = challenge.attempts + 1;
    await cols.otpChallenges.updateOne(
      { id: challenge.id },
      {
        $set: {
          attempts: nextAttempts,
          ...(nextAttempts >= challenge.maxAttempts ? { consumedAt: now } : {}),
        },
      },
    );
    if (nextAttempts >= challenge.maxAttempts) {
      throw new RateLimitError(300, "Too many incorrect OTP attempts. Please request a new OTP.");
    }
    throw new UnauthorizedError("Incorrect OTP. Please try again.");
  }

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const consumeRes = await txCols.otpChallenges.updateOne(
      { id: challenge.id, consumedAt: null },
      { $set: { consumedAt: now } },
    );
    if (consumeRes.modifiedCount === 0) {
      throw new UnauthorizedError("This OTP has already been used. Please request a new code.");
    }

    const existing = await txCols.accounts.findOne({ phoneHash, deletedAt: null });
    if (existing) {
      if (existing.status !== "active") {
        throw new ForbiddenError("Your account is deactivated. Please contact Lifepartner24 support.");
      }

      if (existing.passwordHash) {
        await txCols.accounts.updateOne(
          { id: existing.id },
          { $set: { failedLogins: 0, lockedUntil: null, lastLoginAt: now, updatedAt: now } },
        );
        const session = await issueMemberSessionInTx(txDb, principal, {
          accountId: existing.id,
          fullName: existing.fullName,
          previousSessionToken: input.previousSessionToken,
          auditAction: "member.login_mobile_otp",
          now,
        });
        return {
          status: "signed_in" as const,
          ...session,
        };
      }
    }

    const setupToken = generateOpaqueToken();
    const setupChallengeId = generateId();
    await txCols.otpChallenges.updateMany(
      { phoneHash, purpose: MOBILE_SETUP_PURPOSE, consumedAt: null },
      { $set: { consumedAt: now } },
    );
    await txCols.otpChallenges.insertOne({
      _id: setupChallengeId,
      id: setupChallengeId,
      phoneHash,
      purpose: MOBILE_SETUP_PURPOSE,
      codeHmac: sha256Token(setupToken),
      attempts: 0,
      maxAttempts: 3,
      expiresAt: now + OTP_SETUP_TTL_MS,
      consumedAt: null,
      createdAt: now,
      ipHash: principal.ipHash,
    });

    if (existing) {
      return {
        status: "needs_password" as const,
        setupToken,
        fullName: existing.fullName,
      };
    }

    return {
      status: "needs_registration" as const,
      setupToken,
    };
  }, db);
}

export async function completeMobileOtpSetup(
  principal: AnonymousPrincipal,
  input: {
    phoneRaw: string;
    setupToken: string;
    fullName?: string;
    email?: string;
    password: string;
    confirmPassword: string;
    termsAccepted?: boolean;
    previousSessionToken?: string;
    now?: number;
    db?: Db;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  accountId: string;
  fullName: string;
  isNewUser: boolean;
}> {
  const env = getEnv();
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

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

  const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
  const setupTokenHash = sha256Token(input.setupToken);

  const pendingSetup = await cols.otpChallenges.findOne({
    phoneHash,
    purpose: MOBILE_SETUP_PURPOSE,
    codeHmac: setupTokenHash,
    consumedAt: null,
  });
  if (!pendingSetup || pendingSetup.expiresAt <= now) {
    throw new UnauthorizedError("Your mobile verification expired. Please verify your OTP again.");
  }

  const passwordHash = await argon2Hash(input.password, ARGON2ID_OPTS);

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const consumeRes = await txCols.otpChallenges.updateOne(
      { id: pendingSetup.id, consumedAt: null },
      { $set: { consumedAt: now } },
    );
    if (consumeRes.modifiedCount === 0) {
      throw new UnauthorizedError("This verification session was already used. Please request a new OTP.");
    }

    const existing = await txCols.accounts.findOne({ phoneHash, deletedAt: null });
    if (existing) {
      if (existing.status !== "active") {
        throw new ForbiddenError("Your account is deactivated. Please contact Lifepartner24 support.");
      }

      await txCols.accounts.updateOne(
        { id: existing.id },
        {
          $set: {
            passwordHash,
            failedLogins: 0,
            lockedUntil: null,
            lastLoginAt: now,
            updatedAt: now,
          },
        },
      );

      const session = await issueMemberSessionInTx(txDb, principal, {
        accountId: existing.id,
        fullName: existing.fullName,
        previousSessionToken: input.previousSessionToken,
        auditAction: "member.mobile_password_setup",
        now,
      });

      return { ...session, isNewUser: false };
    }

    if (!input.termsAccepted) {
      throw new ValidationError("You must accept the Terms and Conditions and Privacy Policy");
    }
    const cleanName = (input.fullName ?? "").trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      throw new ValidationError("Full name must be between 2 and 100 characters");
    }

    let emailHash: Buffer | null = null;
    let cleanEmail: string | null = null;
    if (input.email && input.email.trim()) {
      cleanEmail = normalizeEmail(input.email);
      if (isAdminEmail(cleanEmail)) {
        throw new ValidationError("This email address cannot be used for member registration");
      }
      emailHash = hmacKeyedHash(env.HMAC_PEPPER, cleanEmail);
      const emailOwner = await txCols.accounts.findOne({ emailHash }, { projection: { id: 1 } });
      if (emailOwner) {
        throw new ConflictError(
          "An account with this email already exists. Please sign in with Google or leave email blank.",
        );
      }
    }

    const accountId = generateId();
    const phoneEnc = encryptField("accounts", "phone_enc", accountId, phoneE164);
    const emailEnc = cleanEmail ? encryptField("accounts", "email_enc", accountId, cleanEmail) : null;

    await txCols.accounts.insertOne({
      _id: accountId,
      id: accountId,
      fullName: cleanName,
      phoneHash,
      phoneEnc,
      phoneLast4: phoneLast4(phoneE164),
      emailHash,
      emailEnc,
      emailVerifiedAt: null,
      passwordHash,
      failedLogins: 0,
      lockedUntil: null,
      termsAcceptedAt: now,
      preferredLanguage: "en",
      status: "active",
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      deletedAt: null,
    });

    const session = await issueMemberSessionInTx(txDb, principal, {
      accountId,
      fullName: cleanName,
      previousSessionToken: input.previousSessionToken,
      auditAction: "member.register_mobile_otp",
      now,
    });

    return { ...session, isNewUser: true };
  }, db);
}
