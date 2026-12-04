import crypto from "node:crypto";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import * as OTPAuth from "otpauth";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  roles,
  settings,
  staffAlerts,
  staffRecoveryCodes,
  staffSessions,
  staffSetupTokens,
  staffUserRoles,
  staffUsers,
} from "@/server/db/schema";
import { isPasswordBreached, validateStaffPasswordStrength } from "@/server/security/hibp";
import {
  decryptField,
  encryptField,
  generateId,
  generateOpaqueToken,
  sha256Token,
  timingSafeEqualBuffers,
} from "@/server/services/crypto";
import type { SafeFetchOptions } from "@/server/security/ssrf";
import { writeAuditInTx } from "./audit";
import { assertStaffPermission } from "./permissions";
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
  algorithm: 2 as const, // Argon2id (numeric avoids isolatedModules const-enum issue)
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
};

const PRE_MFA_TTL_MS = 5 * 60 * 1000;
const STAFF_IDLE_TTL_MS = 30 * 60 * 1000;
const STAFF_ABSOLUTE_TTL_MS = 10 * 60 * 60 * 1000;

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

  // Format in Asia/Kolkata (UTC+05:30)
  const ist = new Date(now + 5.5 * 60 * 60 * 1000);
  const day = ist.getUTCDay();
  if (!cfg.days.includes(day)) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const start = cfg.startHour * 60 + cfg.startMinute;
  const end = cfg.endHour * 60 + cfg.endMinute;
  return mins >= start && mins <= end;
}

function generateRecoveryCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < 10; i++) {
    const raw = crypto.randomBytes(5).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5, 10)}`);
  }
  return codes;
}

export function createSetupToken(
  principal: SystemPrincipal,
  options: { ttlMs?: number; db?: AppDb; now?: number } = {},
): { rawToken: string; expiresAt: number } {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const existingStaff = db
    .select({ count: sql<number>`count(*)` })
    .from(staffUsers)
    .get();
  if ((existingStaff?.count ?? 0) > 0) {
    throw new ConflictError("Staff users already exist; first-run setup is disabled");
  }

  const rawToken = generateOpaqueToken();
  const tokenHash = sha256Token(rawToken);
  const expiresAt = now + (options.ttlMs ?? 30 * 60 * 1000);

  db.insert(staffSetupTokens)
    .values({
      id: generateId(),
      tokenHash,
      expiresAt,
      createdAt: now,
    })
    .run();

  return { rawToken, expiresAt };
}

export async function setupFirstAdmin(
  principal: AnonymousPrincipal,
  input: {
    setupToken: string;
    username: string;
    displayName: string;
    email: string;
    password: string;
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: AppDb;
  },
): Promise<{
  staffId: string;
  totpUri: string;
  totpSecretBase32: string;
  recoveryCodes: string[];
}> {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const strengthErr = validateStaffPasswordStrength(input.password);
  if (strengthErr) throw new ValidationError(strengthErr);

  const breached = await isPasswordBreached(input.password, input.hibpFetchOptions);
  if (breached) {
    throw new ValidationError("This password appears in known breaches; choose a unique password");
  }

  const passwordHash = await argon2Hash(input.password, ARGON2ID_OPTS);
  const totpSecret = new OTPAuth.Secret({ size: 20 });
  const recoveryCodesPlain = generateRecoveryCodes();
  const recoveryHashes = await Promise.all(
    recoveryCodesPlain.map((c) => argon2Hash(c, ARGON2ID_OPTS)),
  );

  const tokenHash = sha256Token(input.setupToken);

  return db.transaction(() => {
    const existingCount = db
      .select({ count: sql<number>`count(*)` })
      .from(staffUsers)
      .get();
    if ((existingCount?.count ?? 0) > 0) {
      throw new ConflictError("First-run setup is permanently disabled once an admin exists");
    }

    const tokenRow = db
      .select()
      .from(staffSetupTokens)
      .where(
        and(
          eq(staffSetupTokens.tokenHash, tokenHash),
          isNull(staffSetupTokens.usedAt),
        ),
      )
      .get();

    if (!tokenRow || tokenRow.expiresAt <= now) {
      throw new UnauthorizedError("Invalid or expired setup token");
    }

    const staffId = generateId();
    const emailEnc = encryptField("staff_users", "email_enc", staffId, input.email);
    const mfaSecretEnc = encryptField(
      "staff_users",
      "mfa_secret_enc",
      staffId,
      totpSecret.base32,
    );

    db.insert(staffUsers)
      .values({
        id: staffId,
        username: input.username.trim(),
        displayName: input.displayName.trim(),
        emailEnc,
        passwordHash,
        mfaSecretEnc,
        mfaEnrolledAt: now,
        status: "active",
        workLocation: "office",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const adminRole = db.select().from(roles).where(eq(roles.key, "admin")).get();
    if (!adminRole) throw new Error("Admin role missing; run migrations first");

    db.insert(staffUserRoles)
      .values({
        staffUserId: staffId,
        roleId: adminRole.id,
        grantedBy: staffId,
        grantedAt: now,
      })
      .run();

    for (const codeHash of recoveryHashes) {
      db.insert(staffRecoveryCodes)
        .values({
          id: generateId(),
          staffUserId: staffId,
          codeHash,
          createdAt: now,
        })
        .run();
    }

    db.update(staffSetupTokens)
      .set({ usedAt: now })
      .where(eq(staffSetupTokens.id, tokenRow.id))
      .run();

    writeAuditInTx(principal, db, {
      action: "staff.first_run_setup",
      entityType: "staff_user",
      entityId: staffId,
      outcome: "success",
    });

    const totp = new OTPAuth.TOTP({
      issuer: "Lifepartner24 Desk",
      label: input.username.trim(),
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: totpSecret,
    });

    return {
      staffId,
      totpUri: totp.toString(),
      totpSecretBase32: totpSecret.base32,
      recoveryCodes: recoveryCodesPlain,
    };
  });
}

export async function loginStaffPassword(
  principal: AnonymousPrincipal,
  input: {
    username: string;
    password: string;
    accessJwtSub: string;
    now?: number;
    db?: AppDb;
  },
): Promise<{
  preMfaToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  staffId: string;
  mfaRequired: true;
}> {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const user = db
    .select()
    .from(staffUsers)
    .where(sql`lower(${staffUsers.username}) = lower(${input.username.trim()})`)
    .get();

  // Always run Argon2 verify (or dummy verify) to mitigate timing side-channels
  const dummyHash =
    "$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  if (!user) {
    await argon2Verify(dummyHash, input.password).catch(() => false);
    writeAuditInTx(principal, db, {
      action: "auth.staff_login_failed",
      entityType: "staff_user",
      entityId: "unknown",
      outcome: "failure",
    });
    throw new UnauthorizedError("Invalid credentials");
  }

  if (user.lockedUntil && user.lockedUntil > now) {
    const retryAfter = Math.ceil((user.lockedUntil - now) / 1000);
    throw new RateLimitError(retryAfter, "Invalid credentials or account temporarily locked");
  }

  if (user.status !== "active") {
    await argon2Verify(user.passwordHash, input.password).catch(() => false);
    throw new UnauthorizedError("Invalid credentials");
  }

  const validPassword = await argon2Verify(user.passwordHash, input.password);
  if (!validPassword) {
    const nextFailed = user.failedLogins + 1;
    const lockDurationMs =
      nextFailed >= 5 ? Math.min(60, 2 ** (nextFailed - 5)) * 60_000 : 0;
    const lockedUntil = lockDurationMs > 0 ? now + lockDurationMs : null;

    db.update(staffUsers)
      .set({
        failedLogins: nextFailed,
        lockedUntil,
        updatedAt: now,
      })
      .where(eq(staffUsers.id, user.id))
      .run();

    writeAuditInTx(principal, db, {
      action: "auth.staff_login_failed",
      entityType: "staff_user",
      entityId: user.id,
      outcome: "failure",
      metadata: { failedLogins: nextFailed },
    });

    if (lockDurationMs > 0) {
      throw new RateLimitError(Math.ceil(lockDurationMs / 1000), "Invalid credentials");
    }
    throw new UnauthorizedError("Invalid credentials");
  }

  // Password succeeded: reset failure counters and issue pre-MFA session
  const preMfaToken = generateOpaqueToken();
  const tokenHash = sha256Token(preMfaToken);
  const csrfSecret = crypto.randomBytes(32);
  const sessionId = generateId();

  db.transaction(() => {
    db.update(staffUsers)
      .set({ failedLogins: 0, lockedUntil: null, updatedAt: now })
      .where(eq(staffUsers.id, user.id))
      .run();

    db.insert(staffSessions)
      .values({
        id: sessionId,
        staffUserId: user.id,
        tokenHash,
        csrfSecret,
        stage: "pre_mfa",
        accessJwtSub: input.accessJwtSub,
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: now + PRE_MFA_TTL_MS,
        absoluteExpiresAt: now + PRE_MFA_TTL_MS,
        uaSummary: principal.uaSummary.slice(0, 120),
        ipHash: principal.ipHash,
      })
      .run();
  });

  return {
    preMfaToken,
    csrfSecret,
    sessionId,
    staffId: user.id,
    mfaRequired: true,
  };
}

export async function verifyStaffTotpOrRecovery(
  principal: AnonymousPrincipal | StaffPrincipal,
  input: {
    preMfaToken: string;
    code: string;
    now?: number;
    db?: AppDb;
  },
): Promise<{
  sessionToken: string;
  csrfSecret: Buffer;
  sessionId: string;
  staffPrincipal: StaffPrincipal;
  afterHours: boolean;
}> {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const preHash = sha256Token(input.preMfaToken);

  const sessionRow = db
    .select()
    .from(staffSessions)
    .where(eq(staffSessions.tokenHash, preHash))
    .get();

  if (
    !sessionRow ||
    sessionRow.stage !== "pre_mfa" ||
    sessionRow.revokedAt !== null ||
    sessionRow.absoluteExpiresAt <= now
  ) {
    throw new UnauthorizedError("MFA session invalid or expired");
  }

  const user = db
    .select()
    .from(staffUsers)
    .where(eq(staffUsers.id, sessionRow.staffUserId))
    .get();

  if (!user || user.status !== "active" || !user.mfaSecretEnc) {
    throw new UnauthorizedError("MFA verification failed");
  }

  const normalizedCode = input.code.trim().toUpperCase();
  let verified = false;
  let matchedStep: number | null = null;
  let usedRecoveryCodeId: string | null = null;

  if (/^\d{6}$/.test(normalizedCode)) {
    const secretBase32 = decryptField(
      "staff_users",
      "mfa_secret_enc",
      user.id,
      user.mfaSecretEnc,
    );
    const totp = new OTPAuth.TOTP({
      issuer: "Lifepartner24 Desk",
      label: user.username,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });

    const delta = totp.validate({
      token: normalizedCode,
      window: 1,
      timestamp: now,
    });
    if (delta !== null) {
      const currentStep = Math.floor(now / 30_000) + delta;
      // Replay protection: step must be strictly greater than last used step
      if (user.mfaLastStep === null || currentStep > user.mfaLastStep) {
        verified = true;
        matchedStep = currentStep;
      }
    }
  } else if (/^[A-F0-9]{5}-[A-F0-9]{5}$/.test(normalizedCode)) {
    const unusedCodes = db
      .select()
      .from(staffRecoveryCodes)
      .where(
        and(
          eq(staffRecoveryCodes.staffUserId, user.id),
          isNull(staffRecoveryCodes.usedAt),
        ),
      )
      .all();

    for (const rc of unusedCodes) {
      if (await argon2Verify(rc.codeHash, normalizedCode)) {
        verified = true;
        usedRecoveryCodeId = rc.id;
        break;
      }
    }
  }

  if (!verified) {
    writeAuditInTx(principal, db, {
      action: "auth.staff_mfa_failed",
      entityType: "staff_user",
      entityId: user.id,
      outcome: "failure",
    });
    throw new UnauthorizedError("Invalid authentication code");
  }

  const userRoleRows = db
    .select({ key: roles.key })
    .from(staffUserRoles)
    .innerJoin(roles, eq(staffUserRoles.roleId, roles.id))
    .where(eq(staffUserRoles.staffUserId, user.id))
    .all();

  const assignedRoles = userRoleRows.map((r) => r.key as RoleKey);
  const afterHours = !isWithinOfficeHours(principal, now, db);

  const fullToken = generateOpaqueToken();
  const fullHash = sha256Token(fullToken);
  const fullCsrfSecret = crypto.randomBytes(32);
  const fullSessionId = generateId();

  const staffPrincipal: StaffPrincipal = {
    kind: "staff",
    staffId: user.id,
    displayName: user.displayName,
    roles: assignedRoles,
    sessionId: fullSessionId,
    mfa: true,
    accessJwtSub: sessionRow.accessJwtSub,
    requestId: principal.requestId,
    ipHash: "ipHash" in principal ? principal.ipHash : undefined,
  };

  db.transaction(() => {
    // Rotate pre_mfa session
    db.update(staffSessions)
      .set({ revokedAt: now, revokedReason: "upgraded_to_full_mfa" })
      .where(eq(staffSessions.id, sessionRow.id))
      .run();

    if (matchedStep !== null) {
      db.update(staffUsers)
        .set({ mfaLastStep: matchedStep, lastLoginAt: now, updatedAt: now })
        .where(eq(staffUsers.id, user.id))
        .run();
    } else {
      db.update(staffUsers)
        .set({ lastLoginAt: now, updatedAt: now })
        .where(eq(staffUsers.id, user.id))
        .run();
    }

    if (usedRecoveryCodeId) {
      db.update(staffRecoveryCodes)
        .set({ usedAt: now })
        .where(eq(staffRecoveryCodes.id, usedRecoveryCodeId))
        .run();
    }

    db.insert(staffSessions)
      .values({
        id: fullSessionId,
        staffUserId: user.id,
        tokenHash: fullHash,
        csrfSecret: fullCsrfSecret,
        stage: "full",
        mfaVerifiedAt: now,
        accessJwtSub: sessionRow.accessJwtSub,
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: now + STAFF_IDLE_TTL_MS,
        absoluteExpiresAt: now + STAFF_ABSOLUTE_TTL_MS,
        uaSummary: sessionRow.uaSummary,
        ipHash: sessionRow.ipHash,
      })
      .run();

    if (afterHours) {
      db.insert(staffAlerts)
        .values({
          id: generateId(),
          kind: "after_hours_access",
          targetRole: "admin",
          staffUserId: user.id,
          createdAt: now,
        })
        .run();
    }

    writeAuditInTx(staffPrincipal, db, {
      action: "staff.login",
      entityType: "staff_user",
      entityId: user.id,
      outcome: "success",
      afterHours,
      metadata: {
        usedRecoveryCode: Boolean(usedRecoveryCodeId),
      },
    });
  });

  return {
    sessionToken: fullToken,
    csrfSecret: fullCsrfSecret,
    sessionId: fullSessionId,
    staffPrincipal,
    afterHours,
  };
}

export function lookupStaffSession(
  principal: Principal,
  rawToken: string,
  options: { expectedAccessSub?: string; now?: number; db?: AppDb } = {},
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
      displayName: staffUsers.displayName,
    })
    .from(staffSessions)
    .innerJoin(staffUsers, eq(staffSessions.staffUserId, staffUsers.id))
    .where(eq(staffSessions.tokenHash, tokenHash))
    .get();

  if (!row) return null;
  const { session, userStatus, displayName } = row;
  if (
    userStatus !== "active" ||
    session.stage !== "full" ||
    session.mfaVerifiedAt === null ||
    session.revokedAt !== null ||
    session.idleExpiresAt <= now ||
    session.absoluteExpiresAt <= now
  ) {
    return null;
  }

  if (
    options.expectedAccessSub &&
    !timingSafeEqualBuffers(
      Buffer.from(session.accessJwtSub, "utf8"),
      Buffer.from(options.expectedAccessSub, "utf8"),
    )
  ) {
    return null;
  }

  const userRoles = db
    .select({ key: roles.key })
    .from(staffUserRoles)
    .innerJoin(roles, eq(staffUserRoles.roleId, roles.id))
    .where(eq(staffUserRoles.staffUserId, session.staffUserId))
    .all()
    .map((r) => r.key as RoleKey);

  db.update(staffSessions)
    .set({
      lastSeenAt: now,
      idleExpiresAt: Math.min(session.absoluteExpiresAt, now + STAFF_IDLE_TTL_MS),
    })
    .where(eq(staffSessions.id, session.id))
    .run();

  return {
    principal: {
      kind: "staff",
      staffId: session.staffUserId,
      displayName,
      roles: userRoles,
      sessionId: session.id,
      mfa: true,
      accessJwtSub: session.accessJwtSub,
      requestId: principal.requestId,
    },
    csrfSecret: session.csrfSecret,
  };
}

export async function createStaffUser(
  principal: StaffPrincipal,
  input: {
    username: string;
    displayName: string;
    email: string;
    password: string;
    roleKeys: RoleKey[];
    workLocation?: "office" | "home" | "both";
    hibpFetchOptions?: SafeFetchOptions;
    now?: number;
    db?: AppDb;
  },
): Promise<{ staffId: string; totpUri: string; totpSecretBase32: string }> {
  assertStaffPermission(principal, "P37");
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  if (input.roleKeys.length === 0) {
    throw new ValidationError("At least one role is required");
  }

  const strengthErr = validateStaffPasswordStrength(input.password);
  if (strengthErr) throw new ValidationError(strengthErr);
  if (await isPasswordBreached(input.password, input.hibpFetchOptions)) {
    throw new ValidationError("Password appears in known breaches");
  }

  const passwordHash = await argon2Hash(input.password, ARGON2ID_OPTS);
  const totpSecret = new OTPAuth.Secret({ size: 20 });

  return db.transaction(() => {
    const staffId = generateId();
    const emailEnc = encryptField("staff_users", "email_enc", staffId, input.email);
    const mfaSecretEnc = encryptField("staff_users", "mfa_secret_enc", staffId, totpSecret.base32);

    db.insert(staffUsers)
      .values({
        id: staffId,
        username: input.username.trim(),
        displayName: input.displayName.trim(),
        emailEnc,
        passwordHash,
        mfaSecretEnc,
        mfaEnrolledAt: now,
        status: "active",
        workLocation: input.workLocation ?? "office",
        createdBy: principal.staffId,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const roleRows = db
      .select()
      .from(roles)
      .where(inArray(roles.key, input.roleKeys))
      .all();

    if (roleRows.length !== input.roleKeys.length) {
      throw new ValidationError("Unknown role key");
    }

    for (const r of roleRows) {
      db.insert(staffUserRoles)
        .values({
          staffUserId: staffId,
          roleId: r.id,
          grantedBy: principal.staffId,
          grantedAt: now,
        })
        .run();
    }

    writeAuditInTx(principal, db, {
      action: "staff.user_created",
      entityType: "staff_user",
      entityId: staffId,
      outcome: "success",
      metadata: { roles: input.roleKeys.join(",") },
    });

    const totp = new OTPAuth.TOTP({
      issuer: "Lifepartner24 Desk",
      label: input.username.trim(),
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: totpSecret,
    });

    return {
      staffId,
      totpUri: totp.toString(),
      totpSecretBase32: totpSecret.base32,
    };
  });
}

export function updateStaffRoles(
  principal: StaffPrincipal,
  input: {
    targetStaffId: string;
    roleKeys: RoleKey[];
    now?: number;
    db?: AppDb;
  },
): void {
  assertStaffPermission(principal, "P37");
  if (input.targetStaffId === principal.staffId) {
    // PRD §5 P37: An admin cannot change their own roles
    throw new ForbiddenError("Admins cannot change their own roles");
  }
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  db.transaction(() => {
    const roleRows = db
      .select()
      .from(roles)
      .where(inArray(roles.key, input.roleKeys))
      .all();
    if (roleRows.length !== input.roleKeys.length) {
      throw new ValidationError("Unknown role key");
    }

    db.delete(staffUserRoles)
      .where(eq(staffUserRoles.staffUserId, input.targetStaffId))
      .run();

    for (const r of roleRows) {
      db.insert(staffUserRoles)
        .values({
          staffUserId: input.targetStaffId,
          roleId: r.id,
          grantedBy: principal.staffId,
          grantedAt: now,
        })
        .run();
    }

    // PRD §5: Changing roles rotates the affected user's sessions
    db.update(staffSessions)
      .set({ revokedAt: now, revokedReason: "role_changed" })
      .where(
        and(
          eq(staffSessions.staffUserId, input.targetStaffId),
          isNull(staffSessions.revokedAt),
        ),
      )
      .run();

    writeAuditInTx(principal, db, {
      action: "staff.role_change",
      entityType: "staff_user",
      entityId: input.targetStaffId,
      outcome: "success",
      metadata: { roles: input.roleKeys.join(",") },
    });
  });
}

export function revokeStaffSession(
  principal: StaffPrincipal,
  options: { db?: AppDb; now?: number } = {},
): void {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  db.update(staffSessions)
    .set({ revokedAt: now, revokedReason: "staff_logout" })
    .where(eq(staffSessions.id, principal.sessionId))
    .run();
}
