import crypto from "node:crypto";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import { eq, isNull, sql } from "drizzle-orm";
import { ADMIN_EMAIL, isAdminEmail } from "@/server/config/admin";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  roles,
  settings,
  staffSessions,
  staffUserRoles,
  staffUsers,
} from "@/server/db/schema";
import { isPasswordBreached, validateStaffPasswordStrength } from "@/server/security/hibp";
import type { SafeFetchOptions } from "@/server/security/ssrf";
import {
  encryptField,
  generateId,
  generateOpaqueToken,
  sha256Token,
} from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { consumeDurableRateLimit } from "./rateLimit";
import {
  ConflictError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
  type AnonymousPrincipal,
  type Principal,
  type RoleKey,
  type StaffPrincipal,
  type SystemPrincipal,
} from "./types";

const ARGON2ID_OPTS = {
  algorithm: 2 as const,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

const DUMMY_HASH =
  "$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

const ADMIN_IDLE_TTL_MS = 60 * 60 * 1000;
const ADMIN_ABSOLUTE_TTL_MS = 12 * 60 * 60 * 1000;
const FIFTEEN_MIN_MS = 15 * 60 * 1000;

interface OfficeHoursSetting {
  timezone: string;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  days: number[];
}

export function isWithinOfficeHours(
  _principal: Principal,
  now = Date.now(),
  dbOverride?: AppDb,
): boolean {
  const db = dbOverride ?? getDbConnection().db;
  const row = db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, "office_hours"))
    .get();

  const cfg: OfficeHoursSetting = row
    ? (JSON.parse(row.value) as OfficeHoursSetting)
    : {
        timezone: "Asia/Kolkata",
        startHour: 9,
        startMinute: 30,
        endHour: 19,
        endMinute: 0,
        days: [1, 2, 3, 4, 5, 6],
      };

  const ist = new Date(now + 5.5 * 60 * 60 * 1000);
  const day = ist.getUTCDay();
  if (!cfg.days.includes(day)) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const start = cfg.startHour * 60 + cfg.startMinute;
  const end = cfg.endHour * 60 + cfg.endMinute;
  return mins >= start && mins <= end;
}

/**
 * One-time server-side provisioning for the single fixed Administrator account.
 * Cannot be called over HTTP and permanently refuses if any admin row already exists.
 */
export async function provisionSingleAdmin(
  principal: SystemPrincipal,
  input: {
    password: string;
    displayName?: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: AppDb;
  },
): Promise<{ adminId: string; email: string }> {
  if (principal.kind !== "system") {
    throw new Error("provisionSingleAdmin requires SystemPrincipal");
  }
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const strengthErr = validateStaffPasswordStrength(input.password);
  if (strengthErr) throw new ValidationError(strengthErr);

  if (await isPasswordBreached(input.password, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; choose a unique password");
  }

  const passwordHash = await argon2Hash(input.password, ARGON2ID_OPTS);

  return db.transaction(() => {
    const existingCount = db
      .select({ count: sql<number>`count(*)` })
      .from(staffUsers)
      .get();
    if ((existingCount?.count ?? 0) > 0) {
      throw new ConflictError("Administrator account is already provisioned");
    }

    const adminRole = db.select().from(roles).where(eq(roles.key, "admin")).get();
    if (!adminRole) {
      throw new Error("Admin role missing; run database migrations first");
    }

    const adminId = generateId();
    const emailEnc = encryptField("staff_users", "email_enc", adminId, ADMIN_EMAIL);

    db.insert(staffUsers)
      .values({
        id: adminId,
        username: ADMIN_EMAIL,
        displayName: (input.displayName ?? "Administrator").trim(),
        emailEnc,
        passwordHash,
        mfaEnrolledAt: now,
        status: "active",
        workLocation: "office",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(staffUserRoles)
      .values({
        staffUserId: adminId,
        roleId: adminRole.id,
        grantedBy: adminId,
        grantedAt: now,
      })
      .run();

    writeAuditInTx(principal, db, {
      action: "admin.provisioned",
      entityType: "staff_user",
      entityId: adminId,
      outcome: "success",
    });

    return { adminId, email: ADMIN_EMAIL };
  });
}

/**
 * Controlled emergency server-side CLI recovery process for exceptional security incidents.
 * Never exposed via HTTP APIs or the web interface.
 */
export async function emergencyResetAdminPassword(
  principal: SystemPrincipal,
  input: {
    newPassword: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: AppDb;
  },
): Promise<{ adminId: string }> {
  if (principal.kind !== "system") {
    throw new Error("emergencyResetAdminPassword requires SystemPrincipal");
  }
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const strengthErr = validateStaffPasswordStrength(input.newPassword);
  if (strengthErr) throw new ValidationError(strengthErr);

  if (await isPasswordBreached(input.newPassword, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; choose a unique password");
  }

  const admin = db
    .select()
    .from(staffUsers)
    .where(sql`lower(${staffUsers.username}) = ${ADMIN_EMAIL}`)
    .get();
  if (!admin) {
    throw new ValidationError("Administrator has not been provisioned yet");
  }

  const passwordHash = await argon2Hash(input.newPassword, ARGON2ID_OPTS);

  db.transaction(() => {
    db.update(staffUsers)
      .set({
        passwordHash,
        failedLogins: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(staffUsers.id, admin.id))
      .run();

    db.update(staffSessions)
      .set({ revokedAt: now, revokedReason: "emergency_recovery" })
      .where(isNull(staffSessions.revokedAt))
      .run();

    writeAuditInTx(principal, db, {
      action: "admin.emergency_password_recovery",
      entityType: "staff_user",
      entityId: admin.id,
      outcome: "success",
    });
  });

  return { adminId: admin.id };
}

export async function loginAdminWithPassword(
  principal: AnonymousPrincipal,
  input: {
    email: string;
    password: string;
    previousSessionToken?: string;
    now?: number;
    db?: AppDb;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  adminPrincipal: StaffPrincipal;
}> {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const ipKey = principal.ipHash.toString("hex");
  consumeDurableRateLimit(
    principal,
    { bucketKey: `admin_login:ip:${ipKey}`, windowMs: FIFTEEN_MIN_MS, maxRequests: 15 },
    { now, db },
  );

  if (!isAdminEmail(input.email)) {
    await argon2Verify(DUMMY_HASH, input.password).catch(() => false);
    writeAuditInTx(principal, db, {
      action: "auth.admin_login_failed",
      entityType: "staff_user",
      entityId: "unknown",
      outcome: "failure",
    });
    throw new UnauthorizedError("Invalid administrator credentials");
  }

  const user = db
    .select()
    .from(staffUsers)
    .where(sql`lower(${staffUsers.username}) = ${ADMIN_EMAIL}`)
    .get();

  if (!user || user.status !== "active") {
    await argon2Verify(DUMMY_HASH, input.password).catch(() => false);
    writeAuditInTx(principal, db, {
      action: "auth.admin_login_failed",
      entityType: "staff_user",
      entityId: user?.id ?? "unprovisioned",
      outcome: "failure",
    });
    throw new UnauthorizedError("Invalid administrator credentials");
  }

  if (user.lockedUntil && user.lockedUntil > now) {
    const retryAfter = Math.ceil((user.lockedUntil - now) / 1000);
    throw new RateLimitError(retryAfter, "Too many failed attempts. Please wait before retrying.");
  }

  const valid = await argon2Verify(user.passwordHash, input.password).catch(() => false);
  if (!valid) {
    const nextFailed = user.failedLogins + 1;
    const lockDurationMs =
      nextFailed >= 5 ? Math.min(60, 2 ** (nextFailed - 5)) * 60_000 : 0;
    const lockedUntil = lockDurationMs > 0 ? now + lockDurationMs : null;

    db.update(staffUsers)
      .set({ failedLogins: nextFailed, lockedUntil, updatedAt: now })
      .where(eq(staffUsers.id, user.id))
      .run();

    writeAuditInTx(principal, db, {
      action: "auth.admin_login_failed",
      entityType: "staff_user",
      entityId: user.id,
      outcome: "failure",
      metadata: { failedLogins: nextFailed },
    });

    if (lockDurationMs > 0) {
      throw new RateLimitError(
        Math.ceil(lockDurationMs / 1000),
        "Too many failed attempts. Please wait before retrying.",
      );
    }
    throw new UnauthorizedError("Invalid administrator credentials");
  }

  const sessionToken = generateOpaqueToken();
  const tokenHash = sha256Token(sessionToken);
  const csrfSecret = crypto.randomBytes(32);
  const sessionId = generateId();

  const adminPrincipal: StaffPrincipal = {
    kind: "staff",
    staffId: user.id,
    displayName: user.displayName,
    roles: ["admin"] as RoleKey[],
    sessionId,
    mfa: true,
    accessJwtSub: "local-admin",
    requestId: principal.requestId,
    ipHash: principal.ipHash,
  };

  db.transaction(() => {
    if (input.previousSessionToken) {
      const prevHash = sha256Token(input.previousSessionToken);
      db.update(staffSessions)
        .set({ revokedAt: now, revokedReason: "rotated_on_login" })
        .where(eq(staffSessions.tokenHash, prevHash))
        .run();
    }

    db.update(staffUsers)
      .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: now, updatedAt: now })
      .where(eq(staffUsers.id, user.id))
      .run();

    db.insert(staffSessions)
      .values({
        id: sessionId,
        staffUserId: user.id,
        tokenHash,
        csrfSecret,
        stage: "full",
        mfaVerifiedAt: now,
        accessJwtSub: "local-admin",
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: now + ADMIN_IDLE_TTL_MS,
        absoluteExpiresAt: now + ADMIN_ABSOLUTE_TTL_MS,
        uaSummary: principal.uaSummary.slice(0, 120),
        ipHash: principal.ipHash,
      })
      .run();

    writeAuditInTx(adminPrincipal, db, {
      action: "admin.login",
      entityType: "staff_user",
      entityId: user.id,
      outcome: "success",
      afterHours: !isWithinOfficeHours(principal, now, db),
    });
  });

  return {
    sessionToken,
    csrfSecret,
    sessionId,
    adminPrincipal,
  };
}

export function lookupStaffSession(
  principal: Principal,
  rawToken: string,
  options: { now?: number; db?: AppDb } = {},
): {
  principal: StaffPrincipal;
  csrfSecret: Buffer;
} | null {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const tokenHash = sha256Token(rawToken);

  const row = db
    .select({
      session: staffSessions,
      userStatus: staffUsers.status,
      username: staffUsers.username,
      displayName: staffUsers.displayName,
    })
    .from(staffSessions)
    .innerJoin(staffUsers, eq(staffSessions.staffUserId, staffUsers.id))
    .where(eq(staffSessions.tokenHash, tokenHash))
    .get();

  if (!row) return null;
  const { session, userStatus, username, displayName } = row;
  if (
    userStatus !== "active" ||
    !isAdminEmail(username) ||
    session.stage !== "full" ||
    session.revokedAt !== null ||
    session.idleExpiresAt <= now ||
    session.absoluteExpiresAt <= now
  ) {
    return null;
  }

  db.update(staffSessions)
    .set({
      lastSeenAt: now,
      idleExpiresAt: Math.min(session.absoluteExpiresAt, now + ADMIN_IDLE_TTL_MS),
    })
    .where(eq(staffSessions.id, session.id))
    .run();

  return {
    principal: {
      kind: "staff",
      staffId: session.staffUserId,
      displayName,
      roles: ["admin"],
      sessionId: session.id,
      mfa: true,
      accessJwtSub: session.accessJwtSub,
      requestId: principal.requestId,
    },
    csrfSecret: session.csrfSecret,
  };
}

export function revokeStaffSession(
  principal: StaffPrincipal,
  options: { db?: AppDb; now?: number } = {},
): void {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  db.update(staffSessions)
    .set({ revokedAt: now, revokedReason: "admin_logout" })
    .where(eq(staffSessions.id, principal.sessionId))
    .run();
}
