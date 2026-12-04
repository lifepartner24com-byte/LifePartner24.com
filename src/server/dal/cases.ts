import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { getEnv } from "@/server/config/env";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  accounts,
  callLogs,
  cases,
  caseTransitions,
  documents,
  duplicateFlags,
  introductions,
  paymentLedgerEntries,
  photos,
  profileBiodata,
  profiles,
  profileSearchMap,
  riskFlags,
  settings,
  staffAlerts,
  suggestions,
} from "@/server/db/schema";
import {
  computeAgeYears,
  extractBirthYm,
  isEdgeAllowed,
  isMatchableState,
  type CaseState,
  type ClosedOutcome,
  type TransitionId,
} from "@/server/domain/stateMachine";
import {
  decryptField,
  encryptField,
  generateCaseRef,
  generateId,
  hmacKeyedHash,
} from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { getLatestConsentStatus } from "./consents";
import { enqueueNotificationInTx } from "./notifications";
import { assertStaffPermission } from "./permissions";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type MemberPrincipal,
  type Principal,
  type StaffPrincipal,
  type SystemPrincipal,
} from "./types";

export interface VerificationChecklist {
  submitterIdentity: boolean;
  relationship: boolean;
  subjectConsent: boolean;
  minimumAge: boolean;
  serviceExplained: boolean;
  offsitePaymentExplained: boolean;
  recordingNotice?: boolean;
}

function getMinAgeSetting(db: AppDb, gender: "male" | "female"): number {
  const key = gender === "female" ? "min_age_female" : "min_age_male";
  const row = db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).get();
  if (!row) return gender === "female" ? 18 : 21;
  return Number(JSON.parse(row.value));
}

function getPhotoMinCount(db: AppDb): number {
  const row = db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, "photo_min_count"))
    .get();
  return row ? Number(JSON.parse(row.value)) : 2;
}

/**
 * Stage 1 intake submission (T01 -> Submitted, followed immediately by T02 -> DeskCallPending).
 * Enforces self-declared minimum age (18F / 21M), declarations, and flags >3 open profiles or
 * subject_cannot_consent -> lawyer_review_required.
 */
export function submitStage1Case(
  principal: MemberPrincipal,
  input: {
    relationship: "self" | "son" | "daughter" | "brother" | "sister" | "friend" | "relative";
    subjectName: string;
    gender: "male" | "female";
    dobIso: string;
    maritalStatus: "never_married" | "divorced" | "widowed" | "awaiting_divorce" | "annulled";
    religionId: string;
    casteId?: string | null;
    denominationId?: string | null;
    communityOther?: string | null;
    stateId: string;
    cityId?: string | null;
    educationSummary?: string | null;
    occupationSummary?: string | null;
    preferredCallWindow?: string | null;
    callLanguage?: string | null;
    subjectCannotConsent?: boolean;
    declarationsAccepted: {
      authorised: boolean;
      adultKnows: boolean;
      privacyNotice: boolean;
      offsitePaymentUnderstood: boolean;
    };
    now?: number;
    db?: AppDb;
  },
): { profileId: string; caseId: string; refCode: string; state: CaseState } {
  if (principal.kind !== "member") {
    throw new ForbiddenError("Member authentication required");
  }
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const env = getEnv();

  const { authorised, adultKnows, privacyNotice, offsitePaymentUnderstood } =
    input.declarationsAccepted;
  if (!authorised || !adultKnows || !privacyNotice || !offsitePaymentUnderstood) {
    throw new ValidationError("All registration declarations must be accepted");
  }

  const ageYears = computeAgeYears(input.dobIso, now);
  const minAge = getMinAgeSetting(db, input.gender);
  if (ageYears < minAge) {
    // FR-032: under-age submissions are blocked with neutral message and never stored as a case
    throw new ValidationError(
      `Registration is only open to adults meeting the minimum age requirement (${minAge}+).`,
    );
  }

  const birthYm = extractBirthYm(input.dobIso);
  const normalizedName = input.subjectName.trim().toLowerCase().replace(/\s+/g, " ");
  const dupKeyHash = hmacKeyedHash(env.HMAC_PEPPER, `${normalizedName}|${input.dobIso}`);

  return db.transaction(() => {
    const profileId = generateId();
    const caseId = generateId();
    const refCode = generateCaseRef();
    const dobEnc = encryptField("profiles", "dob_enc", profileId, input.dobIso);

    db.insert(profiles)
      .values({
        id: profileId,
        accountId: principal.accountId,
        relationship: input.relationship,
        subjectName: input.subjectName.trim(),
        gender: input.gender,
        dobEnc,
        birthYm,
        maritalStatus: input.maritalStatus,
        religionId: input.religionId,
        casteId: input.casteId ?? null,
        denominationId: input.denominationId ?? null,
        communityOther: input.communityOther ?? null,
        stateId: input.stateId,
        cityId: input.cityId ?? null,
        educationSummary: input.educationSummary ?? null,
        occupationSummary: input.occupationSummary ?? null,
        preferredCallWindow: input.preferredCallWindow ?? null,
        callLanguage: input.callLanguage ?? null,
        subjectCannotConsent: input.subjectCannotConsent ? 1 : 0,
        dupKeyHash,
        isMatchable: 0,
        currentCaseId: caseId,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const slaFirstCallMs = 4 * 60 * 60 * 1000;
    db.insert(cases)
      .values({
        id: caseId,
        refCode,
        profileId,
        accountId: principal.accountId,
        state: "DeskCallPending",
        slaDueAt: now + slaFirstCallMs,
        lawyerReviewRequired: input.subjectCannotConsent ? 1 : 0,
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(caseTransitions)
      .values([
        {
          id: generateId(),
          caseId,
          transitionId: "T01",
          fromState: null,
          toState: "Submitted",
          actorType: "member",
          actorId: principal.accountId,
          requestId: principal.requestId,
          createdAt: now,
        },
        {
          id: generateId(),
          caseId,
          transitionId: "T02",
          fromState: "Submitted",
          toState: "DeskCallPending",
          actorType: "system",
          actorId: "intake-pipeline",
          requestId: principal.requestId,
          createdAt: now,
        },
      ])
      .run();

    // Sync contentless FTS5 index via raw SQLite driver
    const conn = input.db ? null : getDbConnection();
    if (conn) {
      const ftsInfo = conn.sqlite
        .prepare("INSERT INTO profile_search_fts(subject_name, ref_code) VALUES (?, ?)")
        .run(input.subjectName.trim(), refCode);
      db.insert(profileSearchMap)
        .values({
          profileId,
          ftsRowid: Number(ftsInfo.lastInsertRowid),
        })
        .run();
    }

    // Check duplicate name+DOB
    const existingDup = db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.dupKeyHash, dupKeyHash), isNull(profiles.deletedAt)))
      .all()
      .filter((p) => p.id !== profileId);

    for (const other of existingDup) {
      db.insert(duplicateFlags)
        .values({
          id: generateId(),
          profileId,
          otherProfileId: other.id,
          kind: "name_dob",
          status: "open",
          createdAt: now,
        })
        .run();
    }

    // Check many open profiles (> 3 open cases -> flag account for review, FR-036)
    const openCountRow = db
      .select({ count: sql<number>`count(*)` })
      .from(cases)
      .where(and(eq(cases.accountId, principal.accountId), sql`${cases.state} <> 'Closed'`))
      .get();
    if ((openCountRow?.count ?? 0) > 3) {
      db.insert(riskFlags)
        .values({
          id: generateId(),
          accountId: principal.accountId,
          kind: "many_profiles",
          detail: `Account has ${openCountRow!.count} open cases`,
          status: "open",
          createdAt: now,
        })
        .run();
    }

    enqueueNotificationInTx(principal, db, {
      accountId: principal.accountId,
      templateKey: "request_received",
      channel: "in_app",
      vars: { ref: refCode, sla: "4 business hours" },
      now,
    });

    writeAuditInTx(principal, db, {
      action: "case.stage1_submitted",
      entityType: "case",
      entityId: caseId,
      caseId,
      outcome: "success",
      metadata: {
        lawyerReviewRequired: Boolean(input.subjectCannotConsent),
      },
    });

    return { profileId, caseId, refCode, state: "DeskCallPending" as CaseState };
  });
}

/**
 * Keyset-paginated desk queue (P01) within strict query budget <= 3.
 * Unassigned queue projects masked fields only (first name, state/city, birth_ym).
 */
export function listDeskQueue(
  principal: StaffPrincipal,
  options: {
    cursorCreatedAt?: number;
    cursorId?: string;
    limit?: number;
    db?: AppDb;
  } = {},
) {
  assertStaffPermission(principal, "P01");
  const db = options.db ?? getDbConnection().db;
  const limit = Math.min(50, Math.max(1, options.limit ?? 20));

  const baseCond = and(
    or(eq(cases.state, "Submitted"), eq(cases.state, "DeskCallPending")),
    isNull(cases.assignedDeskId),
  );

  const cursorCond =
    options.cursorCreatedAt !== undefined && options.cursorId !== undefined
      ? or(
          gt(cases.createdAt, options.cursorCreatedAt),
          and(
            eq(cases.createdAt, options.cursorCreatedAt),
            gt(cases.id, options.cursorId),
          ),
        )
      : undefined;

  return db
    .select({
      caseId: cases.id,
      refCode: cases.refCode,
      state: cases.state,
      callAttempts: cases.callAttempts,
      slaDueAt: cases.slaDueAt,
      createdAt: cases.createdAt,
      subjectFirstName: sql<string>`substr(${profiles.subjectName}, 1, instr(${profiles.subjectName} || ' ', ' ') - 1)`,
      stateId: profiles.stateId,
      cityId: profiles.cityId,
      birthYm: profiles.birthYm,
    })
    .from(cases)
    .innerJoin(profiles, eq(cases.profileId, profiles.id))
    .where(cursorCond ? and(baseCond, cursorCond) : baseCond)
    .orderBy(asc(cases.createdAt), asc(cases.id))
    .limit(limit)
    .all();
}

export function selfAssignCase(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: AppDb; now?: number } = {},
): void {
  const { scope } = assertStaffPermission(principal, "P02");
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  db.transaction(() => {
    const row = db.select().from(cases).where(eq(cases.id, caseId)).get();
    if (!row) throw new NotFoundError("Case not found");

    const isMatchmakerOnly =
      principal.roles.includes("matchmaker") &&
      !principal.roles.includes("registration_desk") &&
      !principal.roles.includes("admin");

    if (scope === "limited" || isMatchmakerOnly) {
      const mmEligible = new Set<string>([
        "Stage2Received",
        "UnderReview",
        "Active",
        "MatchSuggested",
        "MemberInterested",
        "CounterpartyFlagged",
        "BothConsented",
        "MeetingScheduled",
      ]);
      if (!mmEligible.has(row.state)) {
        throw new ForbiddenError("Matchmaker cannot self-assign before Stage2Received");
      }
      db.update(cases)
        .set({ assignedMatchmakerId: principal.staffId, updatedAt: now })
        .where(eq(cases.id, caseId))
        .run();
    } else {
      db.update(cases)
        .set({ assignedDeskId: principal.staffId, updatedAt: now })
        .where(eq(cases.id, caseId))
        .run();
    }

    writeAuditInTx(principal, db, {
      action: "case.self_assigned",
      entityType: "case",
      entityId: caseId,
      caseId,
      outcome: "success",
    });
  });
}

export function logCallAttempt(
  principal: StaffPrincipal,
  input: {
    caseId: string;
    calledParty: "submitter" | "subject" | "counterparty";
    calledDifferentNumber: boolean;
    outcome:
      | "reached"
      | "no_answer"
      | "busy"
      | "switched_off"
      | "wrong_number"
      | "declined"
      | "callback_requested";
    recordingNoticeGiven: boolean;
    recordingConsent: "yes" | "no" | "not_recorded";
    notes?: string | null;
    nextCallbackAt?: number | null;
    now?: number;
    db?: AppDb;
  },
): { callLogId: string } {
  const db = optionsDb(input.db);
  const now = input.now ?? Date.now();

  return db.transaction(() => {
    const caseRow = db.select().from(cases).where(eq(cases.id, input.caseId)).get();
    if (!caseRow) throw new NotFoundError("Case not found");

    assertStaffPermission(principal, "P08", {
      assignedDeskId: caseRow.assignedDeskId,
      assignedMatchmakerId: caseRow.assignedMatchmakerId,
    });

    const callLogId = generateId();
    const attemptNo = caseRow.callAttempts + 1;
    const notesEnc = input.notes
      ? encryptField("call_logs", "notes_enc", callLogId, input.notes)
      : null;

    db.insert(callLogs)
      .values({
        id: callLogId,
        caseId: input.caseId,
        staffUserId: principal.staffId,
        direction: "outbound",
        attemptNo,
        calledParty: input.calledParty,
        calledDifferentNumber: input.calledDifferentNumber ? 1 : 0,
        outcome: input.outcome,
        recordingNoticeGiven: input.recordingNoticeGiven ? 1 : 0,
        recordingConsent: input.recordingConsent,
        notesEnc,
        startedAt: now,
        nextCallbackAt: input.nextCallbackAt ?? null,
      })
      .run();

    db.update(cases)
      .set({
        callAttempts: attemptNo,
        nextCallbackAt: input.nextCallbackAt ?? caseRow.nextCallbackAt,
        updatedAt: now,
      })
      .where(eq(cases.id, input.caseId))
      .run();

    return { callLogId };
  });
}

function optionsDb(db?: AppDb): AppDb {
  return db ?? getDbConnection().db;
}

/**
 * Authoritative transactional case state transition executor (APP_FLOW §3.2 T01-T36).
 */
export function transitionCaseState(
  principal: MemberPrincipal | StaffPrincipal | SystemPrincipal,
  input: {
    caseId: string;
    transitionId: TransitionId;
    toState: CaseState;
    expectedVersion: number;
    closedOutcome?: ClosedOutcome | null;
    reasonCode?: string | null;
    notes?: string | null;
    planId?: string | null;
    checklist?: VerificationChecklist | null;
    now?: number;
    db?: AppDb;
  },
): { state: CaseState; version: number } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  return db.transaction(() => {
    const caseRow = db.select().from(cases).where(eq(cases.id, input.caseId)).get();
    if (!caseRow) throw new NotFoundError("Case not found");

    if (caseRow.version !== input.expectedVersion) {
      throw new ConflictError("Case was modified concurrently; refresh and retry");
    }

    const fromState = caseRow.state as CaseState;
    if (
      !isEdgeAllowed(
        fromState,
        input.toState,
        input.transitionId,
        principal.kind,
        input.closedOutcome,
      )
    ) {
      throw new ConflictError(
        `Transition ${input.transitionId} (${fromState} -> ${input.toState}) is not allowed for ${principal.kind}`,
      );
    }

    // Actor permission & ownership checks
    if (principal.kind === "member") {
      if (caseRow.accountId !== principal.accountId) {
        throw new NotFoundError("Case not found");
      }
    } else if (principal.kind === "staff") {
      const permMap: Partial<Record<TransitionId, "P09" | "P13" | "P20" | "P21" | "P24" | "P26" | "P28" | "P29" | "P43" | "P44">> = {
        T07: "P09",
        T11: "P13",
        T14: "P20",
        T16: "P21",
        T19: "P24",
        T20: "P24",
        T22: "P26",
        T27: "P28",
        T27b: "P28",
        T28: "P29",
        T31: "P29",
        T33: "P43",
        T36: "P44",
      };
      const perm = permMap[input.transitionId];
      if (perm) {
        assertStaffPermission(principal, perm, {
          assignedDeskId: caseRow.assignedDeskId,
          assignedMatchmakerId: caseRow.assignedMatchmakerId,
        });
      }
    }

    const profileRow = db
      .select()
      .from(profiles)
      .where(eq(profiles.id, caseRow.profileId))
      .get();
    if (!profileRow) throw new NotFoundError("Profile not found");

    // Transition-specific domain guards
    if (input.transitionId === "T07") {
      if (caseRow.lawyerReviewRequired === 1) {
        throw new ConflictError("Case requires lawyer review before ConsentVerified (OI-30)");
      }
      const cl = input.checklist;
      if (
        !cl ||
        !cl.submitterIdentity ||
        !cl.relationship ||
        !cl.subjectConsent ||
        !cl.minimumAge ||
        !cl.serviceExplained ||
        !cl.offsitePaymentExplained
      ) {
        throw new ValidationError("All verification checklist items must be completed");
      }
      const listingConsent = getLatestConsentStatus(principal, profileRow.id, "listing", "", { db });
      if (listingConsent?.status !== "granted") {
        throw new ConflictError("Subject listing consent must be recorded before ConsentVerified");
      }
      const dobIso = decryptField("profiles", "dob_enc", profileRow.id, profileRow.dobEnc);
      const minAge = getMinAgeSetting(db, profileRow.gender as "male" | "female");
      if (computeAgeYears(dobIso, now) < minAge) {
        throw new ConflictError("Subject does not meet minimum age requirement");
      }
    }

    if (input.transitionId === "T11") {
      if (!input.planId) {
        throw new ValidationError("An active plan must be selected before PaymentPending");
      }
    }

    if (input.transitionId === "T12" || input.transitionId === "T14") {
      const verifiedPayment = db
        .select({ id: paymentLedgerEntries.id })
        .from(paymentLedgerEntries)
        .where(
          and(
            eq(paymentLedgerEntries.caseId, caseRow.id),
            eq(paymentLedgerEntries.status, "verified"),
          ),
        )
        .limit(1)
        .get();
      if (!verifiedPayment) {
        throw new ConflictError("Verified payment ledger entry required");
      }
    }

    if (input.transitionId === "T17") {
      const biodata = db
        .select({ profileId: profileBiodata.profileId })
        .from(profileBiodata)
        .where(eq(profileBiodata.profileId, profileRow.id))
        .get();
      if (!biodata) {
        throw new ConflictError("Stage 2 biodata must be saved before submitting");
      }
      const minPhotos = getPhotoMinCount(db);
      const uploadedPhotos = db
        .select({ id: photos.id })
        .from(photos)
        .where(and(eq(photos.profileId, profileRow.id), isNull(photos.deletedAt)))
        .all();
      if (uploadedPhotos.length < minPhotos) {
        throw new ConflictError(`At least ${minPhotos} photos are required`);
      }
    }

    if (input.transitionId === "T20") {
      const listingConsent = getLatestConsentStatus(principal, profileRow.id, "listing", "", { db });
      if (listingConsent?.status !== "granted") {
        throw new ConflictError("Subject listing consent required to activate profile");
      }
      const minPhotos = getPhotoMinCount(db);
      const approvedPhotos = db
        .select({ id: photos.id })
        .from(photos)
        .where(
          and(
            eq(photos.profileId, profileRow.id),
            eq(photos.moderationStatus, "approved"),
            isNull(photos.deletedAt),
          ),
        )
        .all();
      if (approvedPhotos.length < minPhotos) {
        throw new ConflictError(`At least ${minPhotos} approved photos are required for Active`);
      }

      const unapprovedDoc = db
        .select({ id: documents.id })
        .from(documents)
        .where(
          and(
            eq(documents.profileId, profileRow.id),
            isNull(documents.deletedAt),
            or(
              sql`${documents.avStatus} <> 'clean'`,
              sql`${documents.moderationStatus} <> 'approved'`,
            ),
          ),
        )
        .limit(1)
        .get();
      if (unapprovedDoc) {
        throw new ConflictError("All documents must be AV-clean and approved before Active");
      }

      const confirmedDup = db
        .select({ id: duplicateFlags.id })
        .from(duplicateFlags)
        .where(
          and(
            or(
              eq(duplicateFlags.profileId, profileRow.id),
              eq(duplicateFlags.otherProfileId, profileRow.id),
            ),
            eq(duplicateFlags.status, "confirmed"),
          ),
        )
        .limit(1)
        .get();
      if (confirmedDup) {
        throw new ConflictError("Confirmed duplicate blocks profile activation");
      }
    }

    // Fallback check for T26, T29, T32: Active only if no sent suggestions remain
    let effectiveToState = input.toState;
    if (
      (input.transitionId === "T26" ||
        input.transitionId === "T29" ||
        input.transitionId === "T32") &&
      input.toState === "Active"
    ) {
      const remainingSent = db
        .select({ id: suggestions.id })
        .from(suggestions)
        .where(and(eq(suggestions.caseId, caseRow.id), eq(suggestions.status, "sent")))
        .limit(1)
        .get();
      if (remainingSent) {
        effectiveToState = "MatchSuggested";
      }
    }

    const nextVersion = caseRow.version + 1;
    const isMatchableNext = isMatchableState(effectiveToState) ? 1 : 0;

    const updateRes = db
      .update(cases)
      .set({
        state: effectiveToState,
        closedOutcome: effectiveToState === "Closed" ? (input.closedOutcome ?? null) : null,
        closedReasonCode: effectiveToState === "Closed" ? (input.reasonCode ?? null) : null,
        closedAt: effectiveToState === "Closed" ? now : null,
        planId: input.planId ?? caseRow.planId,
        checklist: input.checklist ? JSON.stringify(input.checklist) : caseRow.checklist,
        stage2OpenedAt:
          input.transitionId === "T16" ? now : caseRow.stage2OpenedAt,
        activatedAt:
          input.transitionId === "T20" ? now : caseRow.activatedAt,
        membershipExpiresAt:
          input.transitionId === "T20"
            ? now + 180 * 24 * 60 * 60 * 1000
            : caseRow.membershipExpiresAt,
        version: nextVersion,
        updatedAt: now,
      })
      .where(and(eq(cases.id, caseRow.id), eq(cases.version, input.expectedVersion)))
      .run();

    if (updateRes.changes === 0) {
      throw new ConflictError("Concurrent case update detected");
    }

    // Maintain profiles.is_matchable strictly from the state machine
    db.update(profiles)
      .set({
        isMatchable: isMatchableNext,
        activatedAt: input.transitionId === "T20" ? now : profileRow.activatedAt,
        updatedAt: now,
      })
      .where(eq(profiles.id, profileRow.id))
      .run();

    if (effectiveToState === "Closed") {
      // Close any open suggestions/introductions
      db.update(suggestions)
        .set({ status: "withdrawn", respondedAt: now })
        .where(
          and(
            or(
              eq(suggestions.caseId, caseRow.id),
              eq(suggestions.candidateCaseId, caseRow.id),
            ),
            or(
              eq(suggestions.status, "proposed"),
              eq(suggestions.status, "sent"),
            ),
          ),
        )
        .run();

      db.update(introductions)
        .set({
          state: "closed",
          closeReason: input.reasonCode ?? input.closedOutcome ?? "case_closed",
          closedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            or(
              eq(introductions.aCaseId, caseRow.id),
              eq(introductions.bCaseId, caseRow.id),
            ),
            sql`${introductions.state} <> 'closed'`,
          ),
        )
        .run();

      // Refund-due alert if rejected after verified payment
      if (input.closedOutcome === "Rejected") {
        const hasPaid = db
          .select({ id: paymentLedgerEntries.id })
          .from(paymentLedgerEntries)
          .where(
            and(
              eq(paymentLedgerEntries.caseId, caseRow.id),
              eq(paymentLedgerEntries.status, "verified"),
            ),
          )
          .limit(1)
          .get();
        if (hasPaid) {
          db.insert(staffAlerts)
            .values({
              id: generateId(),
              kind: "refund_due",
              targetRole: "accounts",
              caseId: caseRow.id,
              createdAt: now,
            })
            .run();
        }
      }
    }

    const transId = generateId();
    const notesEnc = input.notes
      ? encryptField("case_transitions", "notes_enc", transId, input.notes)
      : null;

    db.insert(caseTransitions)
      .values({
        id: transId,
        caseId: caseRow.id,
        transitionId: input.transitionId,
        fromState,
        toState: effectiveToState,
        closedOutcome: effectiveToState === "Closed" ? (input.closedOutcome ?? null) : null,
        actorType: principal.kind,
        actorId:
          principal.kind === "member"
            ? principal.accountId
            : principal.kind === "staff"
              ? principal.staffId
              : principal.job,
        reasonCode: input.reasonCode ?? null,
        notesEnc,
        requestId: principal.requestId,
        createdAt: now,
      })
      .run();

    // Queue template-only member notifications (no PII)
    if (input.transitionId === "T16") {
      enqueueNotificationInTx(principal, db, {
        accountId: caseRow.accountId,
        templateKey: "stage2_open",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    } else if (input.transitionId === "T19") {
      enqueueNotificationInTx(principal, db, {
        accountId: caseRow.accountId,
        templateKey: "changes_requested",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    } else if (input.transitionId === "T20") {
      enqueueNotificationInTx(principal, db, {
        accountId: caseRow.accountId,
        templateKey: "profile_active",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    } else if (effectiveToState === "Closed") {
      enqueueNotificationInTx(principal, db, {
        accountId: caseRow.accountId,
        templateKey: "case_closed",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    }

    writeAuditInTx(principal, db, {
      action: `case.transition.${input.transitionId}`,
      entityType: "case",
      entityId: caseRow.id,
      caseId: caseRow.id,
      outcome: "success",
      metadata: { fromState, toState: effectiveToState },
    });

    return { state: effectiveToState, version: nextVersion };
  });
}

/**
 * Owner-scoped lookup: uses single predicate `id = ? AND account_id = principal.accountId`
 * and throws identical NotFoundError whether missing or owned by another member.
 */
export function getCaseForOwner(
  principal: Principal,
  caseId: string,
  options: { db?: AppDb } = {},
): {
  id: string;
  refCode: string;
  state: string;
  closedOutcome: string | null;
  profileId: string;
  subjectName: string;
  relationship: string;
} {
  if (principal.kind !== "member") {
    throw new NotFoundError("Case not found");
  }
  const db = options.db ?? getDbConnection().db;
  const row = db
    .select({
      id: cases.id,
      refCode: cases.refCode,
      state: cases.state,
      closedOutcome: cases.closedOutcome,
      profileId: cases.profileId,
      subjectName: profiles.subjectName,
      relationship: profiles.relationship,
    })
    .from(cases)
    .innerJoin(profiles, eq(cases.profileId, profiles.id))
    .where(and(eq(cases.id, caseId), eq(cases.accountId, principal.accountId)))
    .get();

  if (!row) {
    throw new NotFoundError("Case not found");
  }
  return row;
}

export function getStaffCaseSummary(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const row = db
    .select({
      id: cases.id,
      refCode: cases.refCode,
      state: cases.state,
      assignedDeskId: cases.assignedDeskId,
      assignedMatchmakerId: cases.assignedMatchmakerId,
      subjectName: profiles.subjectName,
    })
    .from(cases)
    .innerJoin(profiles, eq(cases.profileId, profiles.id))
    .where(eq(cases.id, caseId))
    .get();

  if (!row) {
    throw new NotFoundError("Case not found");
  }

  try {
    assertStaffPermission(principal, "P04", {
      assignedDeskId: row.assignedDeskId,
      assignedMatchmakerId: row.assignedMatchmakerId,
    });
  } catch (err) {
    writeAuditInTx(principal, db, {
      action: "authz.denied",
      entityType: "case",
      entityId: caseId,
      caseId,
      outcome: "denied",
      metadata: { permission: "P04" },
    });
    throw err;
  }

  return row;
}

/**
 * Full Stage 2 profile view (P06): DENIED for Registration Desk, allowed for assigned Matchmaker & Admin.
 * Every view is written to audit_log and returns watermark metadata.
 */
export function getStaffCaseFullProfile(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: AppDb; now?: number } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const row = db
    .select({
      caseRow: cases,
      profile: profiles,
      biodata: profileBiodata,
    })
    .from(cases)
    .innerJoin(profiles, eq(cases.profileId, profiles.id))
    .leftJoin(profileBiodata, eq(profiles.id, profileBiodata.profileId))
    .where(eq(cases.id, caseId))
    .get();

  if (!row) throw new NotFoundError("Case not found");

  assertStaffPermission(principal, "P06", {
    assignedDeskId: row.caseRow.assignedDeskId,
    assignedMatchmakerId: row.caseRow.assignedMatchmakerId,
  });

  writeAuditInTx(principal, db, {
    action: "profile.full_view",
    entityType: "profile",
    entityId: row.profile.id,
    caseId,
    outcome: "success",
  });

  return {
    caseId: row.caseRow.id,
    refCode: row.caseRow.refCode,
    state: row.caseRow.state,
    profileId: row.profile.id,
    subjectName: row.profile.subjectName,
    dobIso: decryptField("profiles", "dob_enc", row.profile.id, row.profile.dobEnc),
    biodata: row.biodata
      ? {
          fullName: row.biodata.fullName,
          designation: row.biodata.designation,
          employer: row.biodata.employer,
        }
      : null,
    watermark: `${principal.displayName} · ${new Date(now).toISOString()}`,
  };
}

/**
 * Phone number reveal (P07): DENIED for Matchmaker, allowed for assigned Desk & Admin.
 * Every reveal decrypts phone_enc and is written to audit_log.
 */
export function revealCasePhone(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: AppDb } = {},
): { phoneE164: string } {
  const db = options.db ?? getDbConnection().db;
  const row = db
    .select({
      caseId: cases.id,
      assignedDeskId: cases.assignedDeskId,
      assignedMatchmakerId: cases.assignedMatchmakerId,
      accountId: accounts.id,
      phoneEnc: accounts.phoneEnc,
    })
    .from(cases)
    .innerJoin(accounts, eq(cases.accountId, accounts.id))
    .where(eq(cases.id, caseId))
    .get();

  if (!row) throw new NotFoundError("Case not found");

  assertStaffPermission(principal, "P07", {
    assignedDeskId: row.assignedDeskId,
    assignedMatchmakerId: row.assignedMatchmakerId,
  });

  const phoneE164 = decryptField("accounts", "phone_enc", row.accountId, row.phoneEnc);
  writeAuditInTx(principal, db, {
    action: "profile.phone_reveal",
    entityType: "account",
    entityId: row.accountId,
    caseId,
    outcome: "success",
  });

  return { phoneE164 };
}
