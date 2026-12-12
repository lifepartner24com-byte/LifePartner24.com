import crypto from "node:crypto";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import type { Db } from "mongodb";
import { ADMIN_EMAIL, isAdminEmail } from "@/config/admin";
import { asBuffer, getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import { isPasswordBreached, validateStaffPasswordStrength } from "@/security/hibp";
import type { SafeFetchOptions } from "@/security/ssrf";
import {
  encryptField,
  generateId,
  generateOpaqueToken,
  sha256Token,
} from "@/services/crypto";
import { writeAuditInTx } from "./audit";
import { consumeDurableRateLimit } from "./rateLimit";
import {
  ConflictError,
  ForbiddenError,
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

export async function isWithinOfficeHours(
  _principal: Principal,
  now = Date.now(),
  dbOverride?: Db,
): Promise<boolean> {
  const db = dbOverride ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const row = await cols.settings.findOne(
    { key: "office_hours" },
    { projection: { value: 1 } },
  );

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

export async function provisionSingleAdmin(
  principal: SystemPrincipal,
  input: {
    password: string;
    displayName?: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: Db;
  },
): Promise<{ adminId: string; email: string }> {
  if (principal.kind !== "system") {
    throw new Error("provisionSingleAdmin requires SystemPrincipal");
  }
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  const strengthErr = validateStaffPasswordStrength(input.password);
  if (strengthErr) throw new ValidationError(strengthErr);

  if (await isPasswordBreached(input.password, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; choose a unique password");
  }

  const passwordHash = await argon2Hash(input.password, ARGON2ID_OPTS);

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const existingCount = await txCols.staffUsers.countDocuments();
    if (existingCount > 0) {
      throw new ConflictError("Administrator account is already provisioned");
    }

    const adminRole = await txCols.roles.findOne({ key: "admin" });
    if (!adminRole) {
      throw new Error("Admin role missing; run database migrations first");
    }

    const adminId = generateId();
    const emailEnc = encryptField("staff_users", "email_enc", adminId, ADMIN_EMAIL);

    try {
      await txCols.staffUsers.insertOne({
        _id: adminId,
        id: adminId,
        singletonSlot: 1,
        username: ADMIN_EMAIL,
        displayName: (input.displayName ?? "Administrator").trim(),
        emailEnc,
        passwordHash,
        mfaSecretEnc: null,
        mfaEnrolledAt: now,
        mfaLastStep: null,
        status: "active",
        failedLogins: 0,
        lockedUntil: null,
        workLocation: "office",
        createdBy: null,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: null,
      });
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: number }).code === 11000
      ) {
        throw new ConflictError("Administrator account is already provisioned");
      }
      throw err;
    }

    await txCols.staffUserRoles.insertOne({
      _id: `${adminId}:${adminRole.id}`,
      staffUserId: adminId,
      roleId: adminRole.id,
      grantedBy: adminId,
      grantedAt: now,
    });

    await writeAuditInTx(principal, txDb, {
      action: "admin.provisioned",
      entityType: "staff_user",
      entityId: adminId,
      outcome: "success",
    });

    return { adminId, email: ADMIN_EMAIL };
  }, db);
}

export async function emergencyResetAdminPassword(
  principal: SystemPrincipal,
  input: {
    newPassword: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: Db;
  },
): Promise<{ adminId: string }> {
  if (principal.kind !== "system") {
    throw new Error("emergencyResetAdminPassword requires SystemPrincipal");
  }
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const strengthErr = validateStaffPasswordStrength(input.newPassword);
  if (strengthErr) throw new ValidationError(strengthErr);

  if (await isPasswordBreached(input.newPassword, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; choose a unique password");
  }

  const admin = await cols.staffUsers.findOne({ username: ADMIN_EMAIL });
  if (!admin) {
    throw new ValidationError("Administrator has not been provisioned yet");
  }

  const passwordHash = await argon2Hash(input.newPassword, ARGON2ID_OPTS);

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.staffUsers.updateOne(
      { id: admin.id },
      {
        $set: {
          passwordHash,
          failedLogins: 0,
          lockedUntil: null,
          updatedAt: now,
        },
      },
    );

    await txCols.staffSessions.updateMany(
      { revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "emergency_recovery" } },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.emergency_password_recovery",
      entityType: "staff_user",
      entityId: admin.id,
      outcome: "success",
    });
  }, db);

  return { adminId: admin.id };
}

export async function changeAdminPassword(
  principal: StaffPrincipal,
  input: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: Db;
  },
): Promise<{ adminId: string }> {
  if (principal.kind !== "staff" || !principal.roles.includes("admin")) {
    throw new ForbiddenError("Administrator authentication required");
  }
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  if (input.newPassword !== input.confirmPassword) {
    throw new ValidationError("New passwords do not match");
  }

  const strengthErr = validateStaffPasswordStrength(input.newPassword);
  if (strengthErr) throw new ValidationError(strengthErr);

  if (await isPasswordBreached(input.newPassword, input.hibpFetchOptions)) {
    throw new ValidationError("This password appears in known breaches; choose a unique password");
  }

  const admin = await cols.staffUsers.findOne({ id: principal.staffId, username: ADMIN_EMAIL });
  if (!admin || admin.status !== "active") {
    throw new UnauthorizedError("Administrator account not found or inactive");
  }

  const valid = await argon2Verify(admin.passwordHash, input.currentPassword).catch(() => false);
  if (!valid) {
    await writeAuditInTx(principal, db, {
      action: "admin.password_change_failed",
      entityType: "staff_user",
      entityId: admin.id,
      outcome: "failure",
    });
    throw new UnauthorizedError("Current password is incorrect");
  }

  const passwordHash = await argon2Hash(input.newPassword, ARGON2ID_OPTS);

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.staffUsers.updateOne(
      { id: admin.id },
      {
        $set: {
          passwordHash,
          failedLogins: 0,
          lockedUntil: null,
          updatedAt: now,
        },
      },
    );

    await txCols.staffSessions.updateMany(
      { id: { $ne: principal.sessionId }, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "admin_password_changed" } },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.password_changed",
      entityType: "staff_user",
      entityId: admin.id,
      outcome: "success",
    });
  }, db);

  return { adminId: admin.id };
}

export async function loginAdminWithPassword(
  principal: AnonymousPrincipal,
  input: {
    email: string;
    password: string;
    previousSessionToken?: string;
    now?: number;
    db?: Db;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  adminPrincipal: StaffPrincipal;
}> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const ipKey = principal.ipHash.toString("hex");
  await consumeDurableRateLimit(
    principal,
    { bucketKey: `admin_login:ip:${ipKey}`, windowMs: FIFTEEN_MIN_MS, maxRequests: 15 },
    { now, db },
  );

  if (!isAdminEmail(input.email)) {
    await argon2Verify(DUMMY_HASH, input.password).catch(() => false);
    await writeAuditInTx(principal, db, {
      action: "auth.admin_login_failed",
      entityType: "staff_user",
      entityId: "unknown",
      outcome: "failure",
    });
    throw new UnauthorizedError("Invalid administrator credentials");
  }

  const user = await cols.staffUsers.findOne({ username: ADMIN_EMAIL });

  if (!user || user.status !== "active") {
    await argon2Verify(DUMMY_HASH, input.password).catch(() => false);
    await writeAuditInTx(principal, db, {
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

    await cols.staffUsers.updateOne(
      { id: user.id },
      { $set: { failedLogins: nextFailed, lockedUntil, updatedAt: now } },
    );

    await writeAuditInTx(principal, db, {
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

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    if (input.previousSessionToken) {
      const prevHash = sha256Token(input.previousSessionToken);
      await txCols.staffSessions.updateOne(
        { tokenHash: prevHash },
        { $set: { revokedAt: now, revokedReason: "rotated_on_login" } },
      );
    }

    await txCols.staffUsers.updateOne(
      { id: user.id },
      { $set: { failedLogins: 0, lockedUntil: null, lastLoginAt: now, updatedAt: now } },
    );

    await txCols.staffSessions.insertOne({
      _id: sessionId,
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
      revokedAt: null,
      revokedReason: null,
    });

    const withinHours = await isWithinOfficeHours(principal, now, txDb);
    await writeAuditInTx(adminPrincipal, txDb, {
      action: "admin.login",
      entityType: "staff_user",
      entityId: user.id,
      outcome: "success",
      afterHours: !withinHours,
    });
  }, db);

  return {
    sessionToken,
    csrfSecret,
    sessionId,
    adminPrincipal,
  };
}

export async function lookupStaffSession(
  principal: Principal,
  rawToken: string,
  options: { now?: number; db?: Db } = {},
): Promise<{
  principal: StaffPrincipal;
  csrfSecret: Buffer;
} | null> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  const tokenHash = sha256Token(rawToken);

  const session = await cols.staffSessions.findOne({ tokenHash });
  if (!session) return null;

  const user = await cols.staffUsers.findOne(
    { id: session.staffUserId },
    { projection: { status: 1, username: 1, displayName: 1 } },
  );
  if (!user) return null;

  if (
    user.status !== "active" ||
    !isAdminEmail(user.username) ||
    session.stage !== "full" ||
    session.revokedAt !== null ||
    session.idleExpiresAt <= now ||
    session.absoluteExpiresAt <= now
  ) {
    return null;
  }

  if (now - session.lastSeenAt >= 5 * 60 * 1000) {
    await cols.staffSessions.updateOne(
      { id: session.id },
      {
        $set: {
          lastSeenAt: now,
          idleExpiresAt: Math.min(session.absoluteExpiresAt, now + ADMIN_IDLE_TTL_MS),
        },
      },
    );
  }

  return {
    principal: {
      kind: "staff",
      staffId: session.staffUserId,
      displayName: user.displayName,
      roles: ["admin"],
      sessionId: session.id,
      mfa: true,
      accessJwtSub: session.accessJwtSub,
      requestId: principal.requestId,
    },
    csrfSecret: asBuffer(session.csrfSecret),
  };
}

export async function revokeStaffSession(
  principal: StaffPrincipal,
  options: { db?: Db; now?: number } = {},
): Promise<void> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  await cols.staffSessions.updateOne(
    { id: principal.sessionId },
    { $set: { revokedAt: now, revokedReason: "admin_logout" } },
  );
}
