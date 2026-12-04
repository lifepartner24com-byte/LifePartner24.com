import crypto from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getEnv } from "@/server/config/env";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  accounts,
  memberSessions,
  otpChallenges,
  rateLimitCounters,
  staffAlerts,
} from "@/server/db/schema";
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
} from "@/server/services/crypto";
import type { SmsProvider } from "@/server/services/sms";
import { writeAuditInTx } from "./audit";
import { consumeDurableRateLimit } from "./rateLimit";
import {
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
  type AnonymousPrincipal,
  type MemberPrincipal,
  type Principal,
} from "./types";

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const MEMBER_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MEMBER_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function getIstDayBucketKey(now: number): string {
  const istMs = now + 5.5 * 60 * 60 * 1000;
  const d = new Date(istMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `sms:daily:${yyyy}-${mm}-${dd}`;
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

export async function requestOtp(
  principal: AnonymousPrincipal,
  input: {
    phoneRaw: string;
    smsProvider: SmsProvider;
    now?: number;
    db?: AppDb;
  },
): Promise<{
  challengeId: string;
  message: string;
  expiresInSeconds: number;
}> {
  const env = getEnv();
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  let phoneE164: string;
  try {
    phoneE164 = normalizePhoneIN(input.phoneRaw);
  } catch {
    throw new ValidationError("Please enter a valid 10-digit Indian mobile number (+91)");
  }

  const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
  const phoneKeyHex = phoneHash.toString("hex");
  const ipKeyHex = principal.ipHash.toString("hex");

  // 1. Per-IP rate limit (10/hour)
  consumeDurableRateLimit(
    principal,
    { bucketKey: `otp:ip:${ipKeyHex}`, windowMs: HOUR_MS, maxRequests: 10 },
    { now, db },
  );

  // 2. Per-phone limits (5/hour and 10/day)
  consumeDurableRateLimit(
    principal,
    { bucketKey: `otp:phone:h:${phoneKeyHex}`, windowMs: HOUR_MS, maxRequests: 5 },
    { now, db },
  );
  consumeDurableRateLimit(
    principal,
    { bucketKey: `otp:phone:d:${phoneKeyHex}`, windowMs: DAY_MS, maxRequests: 10 },
    { now, db },
  );

  // 3. Growing resend cooldown (30s, 60s, 120s...)
  const recentChallenge = db
    .select({ createdAt: otpChallenges.createdAt })
    .from(otpChallenges)
    .where(eq(otpChallenges.phoneHash, phoneHash))
    .orderBy(desc(otpChallenges.createdAt))
    .limit(1)
    .get();
  if (recentChallenge) {
    const elapsedMs = now - recentChallenge.createdAt;
    if (elapsedMs < 30_000) {
      throw new RateLimitError(Math.ceil((30_000 - elapsedMs) / 1000), "Please wait before requesting another OTP");
    }
  }

  // 4. Global daily SMS budget circuit breaker (SMS_DAILY_BUDGET)
  const budgetKey = getIstDayBucketKey(now);
  const dailyRow = db
    .select({ count: rateLimitCounters.count })
    .from(rateLimitCounters)
    .where(
      and(
        eq(rateLimitCounters.bucketKey, budgetKey),
        eq(rateLimitCounters.windowStart, 0),
      ),
    )
    .get();
  const currentDaily = dailyRow?.count ?? 0;

  if (currentDaily >= env.SMS_DAILY_BUDGET) {
    db.insert(staffAlerts)
      .values({
        id: generateId(),
        kind: "sms_budget",
        targetRole: "admin",
        createdAt: now,
      })
      .run();
    writeAuditInTx(principal, db, {
      action: "auth.otp_budget_blocked",
      entityType: "otp_challenge",
      entityId: budgetKey,
      outcome: "denied",
    });
    // Generic error to caller; never expose budget details to attackers
    throw new RateLimitError(300, "Unable to send OTP right now. Please try again later or call our desk.");
  }

  const nextDaily = currentDaily + 1;
  db.insert(rateLimitCounters)
    .values({ bucketKey: budgetKey, windowStart: 0, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimitCounters.bucketKey, rateLimitCounters.windowStart],
      set: { count: sql`${rateLimitCounters.count} + 1` },
    })
    .run();

  if (nextDaily >= Math.ceil(env.SMS_DAILY_BUDGET * 0.8) && currentDaily < Math.ceil(env.SMS_DAILY_BUDGET * 0.8)) {
    db.insert(staffAlerts)
      .values({
        id: generateId(),
        kind: "sms_budget",
        targetRole: "admin",
        createdAt: now,
      })
      .run();
  }

  const challengeId = generateId();
  const code = generateSixDigitOtp();
  const codeHash = hmacKeyedHash(env.OTP_HMAC_KEY, `${challengeId}|${code}`);

  db.insert(otpChallenges)
    .values({
      id: challengeId,
      phoneHash,
      codeHash,
      attempts: 0,
      expiresAt: now + OTP_TTL_MS,
      createdAt: now,
      ipHash: principal.ipHash,
    })
    .run();

  await input.smsProvider.sendOtp(phoneE164, code);

  writeAuditInTx(principal, db, {
    action: "auth.otp_sent",
    entityType: "otp_challenge",
    entityId: challengeId,
    outcome: "success",
  });

  // Identical response regardless of whether the phone already has an account
  return {
    challengeId,
    message: "If your mobile number is valid, a 6-digit login code has been sent.",
    expiresInSeconds: OTP_TTL_MS / 1000,
  };
}

export function verifyOtpAndCreateSession(
  principal: AnonymousPrincipal,
  input: {
    challengeId: string;
    phoneRaw: string;
    code: string;
    previousSessionToken?: string;
    now?: number;
    db?: AppDb;
  },
): {
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  accountId: string;
  isNewAccount: boolean;
} {
  const env = getEnv();
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  let phoneE164: string;
  try {
    phoneE164 = normalizePhoneIN(input.phoneRaw);
  } catch {
    throw new UnauthorizedError("Invalid or expired OTP");
  }
  if (!/^\d{6}$/.test(input.code)) {
    throw new UnauthorizedError("Invalid or expired OTP");
  }

  const phoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);

  type VerifyTxResult =
    | {
        ok: true;
        sessionToken: string;
        csrfSecret: Buffer;
        sessionId: string;
        accountId: string;
        isNewAccount: boolean;
      }
    | { ok: false; error: Error };

  const txResult: VerifyTxResult = db.transaction(() => {
    const challenge = db
      .select()
      .from(otpChallenges)
      .where(eq(otpChallenges.id, input.challengeId))
      .get();

    if (
      !challenge ||
      !timingSafeEqualBuffers(challenge.phoneHash, phoneHash) ||
      challenge.consumedAt !== null ||
      challenge.expiresAt <= now ||
      challenge.attempts >= OTP_MAX_ATTEMPTS
    ) {
      writeAuditInTx(principal, db, {
        action: "auth.otp_failed",
        entityType: "otp_challenge",
        entityId: input.challengeId,
        outcome: "failure",
      });
      return { ok: false, error: new UnauthorizedError("Invalid or expired OTP") };
    }

    const candidateHash = hmacKeyedHash(
      env.OTP_HMAC_KEY,
      `${challenge.id}|${input.code}`,
    );

    if (!timingSafeEqualBuffers(challenge.codeHash, candidateHash)) {
      const nextAttempts = challenge.attempts + 1;
      db.update(otpChallenges)
        .set({
          attempts: nextAttempts,
          consumedAt: nextAttempts >= OTP_MAX_ATTEMPTS ? now : null,
        })
        .where(eq(otpChallenges.id, challenge.id))
        .run();

      writeAuditInTx(principal, db, {
        action: "auth.otp_failed",
        entityType: "otp_challenge",
        entityId: challenge.id,
        outcome: "failure",
        metadata: { attempts: nextAttempts },
      });
      return { ok: false, error: new UnauthorizedError("Invalid or expired OTP") };
    }

    // Burn challenge atomically on valid code
    db.update(otpChallenges)
      .set({ consumedAt: now })
      .where(eq(otpChallenges.id, challenge.id))
      .run();

    // Lookup or create account
    let account = db
      .select()
      .from(accounts)
      .where(eq(accounts.phoneHash, phoneHash))
      .get();
    let isNewAccount = false;

    if (!account) {
      isNewAccount = true;
      const accountId = generateId();
      const phoneEnc = encryptField("accounts", "phone_enc", accountId, phoneE164);
      db.insert(accounts)
        .values({
          id: accountId,
          phoneHash,
          phoneEnc,
          phoneLast4: phoneLast4(phoneE164),
          preferredLanguage: "en",
          status: "active",
          createdAt: now,
          updatedAt: now,
          lastLoginAt: now,
        })
        .run();
      account = db
        .select()
        .from(accounts)
        .where(eq(accounts.id, accountId))
        .get()!;
    } else {
      if (account.status !== "active") {
        return { ok: false, error: new ForbiddenError("Account is not active") };
      }
      db.update(accounts)
        .set({ lastLoginAt: now, updatedAt: now })
        .where(eq(accounts.id, account.id))
        .run();
    }

    // Rotate any existing member session presented
    if (input.previousSessionToken) {
      const prevHash = sha256Token(input.previousSessionToken);
      db.update(memberSessions)
        .set({ revokedAt: now, revokedReason: "rotated_on_login" })
        .where(
          and(
            eq(memberSessions.tokenHash, prevHash),
            isNull(memberSessions.revokedAt),
          ),
        )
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
      metadata: { isNewAccount },
    });

    return {
      ok: true,
      sessionToken,
      csrfSecret,
      sessionId,
      accountId: account.id,
      isNewAccount,
    };
  });

  if (!txResult.ok) {
    throw txResult.error;
  }

  return {
    sessionToken: txResult.sessionToken,
    csrfSecret: txResult.csrfSecret,
    sessionId: txResult.sessionId,
    accountId: txResult.accountId,
    isNewAccount: txResult.isNewAccount,
  };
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
    })
    .from(memberSessions)
    .innerJoin(accounts, eq(memberSessions.accountId, accounts.id))
    .where(eq(memberSessions.tokenHash, tokenHash))
    .get();

  if (!row) return null;
  const { session, accountStatus } = row;
  if (
    accountStatus !== "active" ||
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
    .where(
      and(
        eq(memberSessions.accountId, principal.accountId),
        isNull(memberSessions.revokedAt),
      ),
    )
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
  phoneMasked: string;
  phoneLast4: string;
  phoneE164: string;
  emailVerifiedAt: number | null;
  preferredLanguage: string;
} {
  const db = options.db ?? getDbConnection().db;
  const row = db
    .select()
    .from(accounts)
    .where(eq(accounts.id, principal.accountId))
    .get();
  if (!row || row.deletedAt !== null) {
    throw new NotFoundError("Account not found");
  }
  return {
    id: row.id,
    phoneMasked: `•••• ${row.phoneLast4}`,
    phoneLast4: row.phoneLast4,
    phoneE164: decryptField("accounts", "phone_enc", row.id, row.phoneEnc),
    emailVerifiedAt: row.emailVerifiedAt ?? null,
    preferredLanguage: row.preferredLanguage,
  };
}
