import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  cases,
  caseTransitions,
  consentRecords,
  introductions,
  lookupItems,
  meetings,
  partnerPreferences,
  profileBiodata,
  profiles,
  staffAlerts,
  suggestions,
} from "@/server/db/schema";
import { sharedCache } from "@/server/services/cache";
import {
  buildNonIdentifyingSummary,
  MATCHING_ALGORITHM_VERSION,
  rankMutualCandidates,
  type MatchPreferencesInput,
  type MatchProfileInput,
  type NonIdentifyingCandidateSummary,
  type RankedCandidate,
} from "@/server/domain/matching";
import { computeAgeYears, type CaseState } from "@/server/domain/stateMachine";
import { decryptField, encryptField, generateId } from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { enqueueNotificationInTx } from "./notifications";
import { assertStaffPermission } from "./permissions";
import {
  ConflictError,
  NotFoundError,
  type MemberPrincipal,
  type StaffPrincipal,
} from "./types";

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const val = JSON.parse(raw);
    return Array.isArray(val) ? (val as string[]) : [];
  } catch {
    return [];
  }
}

function approximateAgeFromBirthYm(birthYm: number, nowMs: number): number {
  const ist = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  const curYm = ist.getUTCFullYear() * 100 + (ist.getUTCMonth() + 1);
  return Math.floor((curYm - birthYm) / 100);
}

/**
 * Ranks compatible candidates for case A within <= 4 DB queries (TRD §9).
 */
export function findAndRankMatches(
  principal: StaffPrincipal,
  caseId: string,
  options: { now?: number; limit?: number; db?: AppDb } = {},
): RankedCandidate[] {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  // Query 1: Load A's case, profile, preferences, and bio
  const rowA = db
    .select({
      caseRow: cases,
      profile: profiles,
      prefs: partnerPreferences,
      biodata: profileBiodata,
    })
    .from(cases)
    .innerJoin(profiles, eq(cases.profileId, profiles.id))
    .innerJoin(partnerPreferences, eq(profiles.id, partnerPreferences.profileId))
    .leftJoin(profileBiodata, eq(profiles.id, profileBiodata.profileId))
    .where(eq(cases.id, caseId))
    .get();

  if (!rowA) throw new NotFoundError("Matchable case or preferences not found");

  assertStaffPermission(principal, "P25", {
    assignedDeskId: rowA.caseRow.assignedDeskId,
    assignedMatchmakerId: rowA.caseRow.assignedMatchmakerId,
  });

  if (rowA.profile.isMatchable !== 1 || rowA.profile.pausedAt !== null) {
    throw new ConflictError("Profile is not currently matchable");
  }

  // Query 2 (cached): Load lookup education ranks
  let eduRanksList = sharedCache.get<Array<[string, number]>>("lookup:education_ranks");
  if (!eduRanksList) {
    eduRanksList = db
      .select({ id: lookupItems.id, rank: lookupItems.rank })
      .from(lookupItems)
      .where(eq(lookupItems.listKey, "education_level"))
      .all()
      .map((item) => [item.id, item.rank]);
    sharedCache.set("lookup:education_ranks", eduRanksList);
  }
  const eduRanks = new Map<string, number>(eduRanksList);

  // Query 3: Hard-filtered candidate pool with SQL NOT EXISTS exclusions for existing suggestions & confirmed duplicates
  const oppositeGender = rowA.profile.gender === "male" ? "female" : "male";
  const ist = new Date(now + 5.5 * 60 * 60 * 1000);
  const curYear = ist.getUTCFullYear();
  const curMonth = ist.getUTCMonth() + 1;
  const maxBirthYm = (curYear - rowA.prefs.ageMin) * 100 + curMonth;
  const minBirthYm = (curYear - rowA.prefs.ageMax - 1) * 100 + curMonth;

  const candidateRows = db
    .select({
      profile: profiles,
      prefs: partnerPreferences,
      biodata: profileBiodata,
      caseId: cases.id,
    })
    .from(profiles)
    .innerJoin(cases, and(eq(cases.profileId, profiles.id), sql`${cases.state} <> 'Closed'`))
    .innerJoin(partnerPreferences, eq(profiles.id, partnerPreferences.profileId))
    .leftJoin(profileBiodata, eq(profiles.id, profileBiodata.profileId))
    .where(
      and(
        eq(profiles.isMatchable, 1),
        isNull(profiles.pausedAt),
        isNull(profiles.deletedAt),
        eq(profiles.gender, oppositeGender),
        ne(profiles.id, rowA.profile.id),
        ne(profiles.accountId, rowA.profile.accountId),
        sql`${profiles.birthYm} BETWEEN ${minBirthYm} AND ${maxBirthYm}`,
        sql`NOT EXISTS (
          SELECT 1 FROM suggestions s
          WHERE (s.profile_id = ${rowA.profile.id} AND s.candidate_profile_id = ${profiles.id})
             OR (s.profile_id = ${profiles.id} AND s.candidate_profile_id = ${rowA.profile.id})
        )`,
        sql`NOT EXISTS (
          SELECT 1 FROM duplicate_flags df
          WHERE df.status = 'confirmed'
            AND ((df.profile_id = ${rowA.profile.id} AND df.other_profile_id = ${profiles.id})
              OR (df.profile_id = ${profiles.id} AND df.other_profile_id = ${rowA.profile.id}))
        )`,
      ),
    )
    .limit(2000)
    .all();

  const aDobIso = decryptField("profiles", "dob_enc", rowA.profile.id, rowA.profile.dobEnc);
  const aInput: MatchProfileInput = {
    profileId: rowA.profile.id,
    caseId: rowA.caseRow.id,
    accountId: rowA.profile.accountId,
    gender: rowA.profile.gender as "male" | "female",
    ageYears: computeAgeYears(aDobIso, now),
    birthYm: rowA.profile.birthYm,
    heightCm: rowA.profile.heightCm,
    maritalStatus: rowA.profile.maritalStatus,
    religionId: rowA.profile.religionId,
    casteId: rowA.profile.casteId,
    subCasteId: rowA.profile.subCasteId,
    denominationId: rowA.profile.denominationId,
    cityId: rowA.profile.cityId,
    stateId: rowA.profile.stateId,
    educationLevelRank: rowA.profile.educationLevelId
      ? (eduRanks.get(rowA.profile.educationLevelId) ?? null)
      : null,
    occupationId: rowA.profile.occupationId,
    diet: rowA.profile.diet,
    motherTongueId: rowA.profile.motherTongueId,
    languagesKnown: parseJsonArray(rowA.biodata?.languagesKnown),
    smoking: rowA.profile.smoking,
    drinking: rowA.profile.drinking,
    activatedAt: rowA.profile.activatedAt ?? rowA.profile.createdAt,
  };

  const aPrefs: MatchPreferencesInput = {
    ageMin: rowA.prefs.ageMin,
    ageMax: rowA.prefs.ageMax,
    heightMinCm: rowA.prefs.heightMinCm,
    heightMaxCm: rowA.prefs.heightMaxCm,
    maritalStatuses: parseJsonArray(rowA.prefs.maritalStatuses),
    religionIds: parseJsonArray(rowA.prefs.religionIds),
    casteIds: parseJsonArray(rowA.prefs.casteIds),
    denominationIds: parseJsonArray(rowA.prefs.denominationIds),
    educationMinRank: rowA.prefs.educationMinRank,
    occupationIds: parseJsonArray(rowA.prefs.occupationIds),
    stateIds: parseJsonArray(rowA.prefs.stateIds),
    cityIds: parseJsonArray(rowA.prefs.cityIds),
    diets: parseJsonArray(rowA.prefs.diets),
    strictFlags: JSON.parse(rowA.prefs.strictFlags) as MatchPreferencesInput["strictFlags"],
  };

  const candidateInputs = candidateRows
    .map((c) => {
      // Only decrypt DOB for boundary-month candidates to verify exact age (TRD §9)
      const birthYear = Math.floor(c.profile.birthYm / 100);
      const birthMonth = c.profile.birthYm % 100;
      const isBoundary =
        birthMonth === curMonth ||
        birthYear === curYear - rowA.prefs.ageMin ||
        birthYear === curYear - rowA.prefs.ageMax;

      const ageYears = isBoundary
        ? computeAgeYears(
            decryptField("profiles", "dob_enc", c.profile.id, c.profile.dobEnc),
            now,
          )
        : approximateAgeFromBirthYm(c.profile.birthYm, now);

      const profileInput: MatchProfileInput = {
        profileId: c.profile.id,
        caseId: c.caseId,
        accountId: c.profile.accountId,
        gender: c.profile.gender as "male" | "female",
        ageYears,
        birthYm: c.profile.birthYm,
        heightCm: c.profile.heightCm,
        maritalStatus: c.profile.maritalStatus,
        religionId: c.profile.religionId,
        casteId: c.profile.casteId,
        subCasteId: c.profile.subCasteId,
        denominationId: c.profile.denominationId,
        cityId: c.profile.cityId,
        stateId: c.profile.stateId,
        educationLevelRank: c.profile.educationLevelId
          ? (eduRanks.get(c.profile.educationLevelId) ?? null)
          : null,
        occupationId: c.profile.occupationId,
        diet: c.profile.diet,
        motherTongueId: c.profile.motherTongueId,
        languagesKnown: parseJsonArray(c.biodata?.languagesKnown),
        smoking: c.profile.smoking,
        drinking: c.profile.drinking,
        activatedAt: c.profile.activatedAt ?? c.profile.createdAt,
      };

      const prefsInput: MatchPreferencesInput = {
        ageMin: c.prefs.ageMin,
        ageMax: c.prefs.ageMax,
        heightMinCm: c.prefs.heightMinCm,
        heightMaxCm: c.prefs.heightMaxCm,
        maritalStatuses: parseJsonArray(c.prefs.maritalStatuses),
        religionIds: parseJsonArray(c.prefs.religionIds),
        casteIds: parseJsonArray(c.prefs.casteIds),
        denominationIds: parseJsonArray(c.prefs.denominationIds),
        educationMinRank: c.prefs.educationMinRank,
        occupationIds: parseJsonArray(c.prefs.occupationIds),
        stateIds: parseJsonArray(c.prefs.stateIds),
        cityIds: parseJsonArray(c.prefs.cityIds),
        diets: parseJsonArray(c.prefs.diets),
        strictFlags: JSON.parse(c.prefs.strictFlags) as MatchPreferencesInput["strictFlags"],
      };

      return { profile: profileInput, prefs: prefsInput };
    });

  return rankMutualCandidates(aInput, aPrefs, candidateInputs, options.limit ?? 50);
}

/**
 * Staff approves a candidate suggestion and sends it to member A (P26 + T22).
 */
export function approveAndSendSuggestion(
  principal: StaffPrincipal,
  input: {
    caseId: string;
    candidate: RankedCandidate;
    now?: number;
    db?: AppDb;
  },
): { suggestionId: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  return db.transaction(() => {
    const caseRow = db.select().from(cases).where(eq(cases.id, input.caseId)).get();
    if (!caseRow) throw new NotFoundError("Case not found");

    assertStaffPermission(principal, "P26", {
      assignedDeskId: caseRow.assignedDeskId,
      assignedMatchmakerId: caseRow.assignedMatchmakerId,
    });

    if (
      caseRow.state !== "Active" &&
      caseRow.state !== "MatchSuggested" &&
      caseRow.state !== "MemberInterested" &&
      caseRow.state !== "CounterpartyFlagged"
    ) {
      throw new ConflictError("Case is not in an active matching state");
    }

    const suggestionId = generateId();
    db.insert(suggestions)
      .values({
        id: suggestionId,
        caseId: caseRow.id,
        profileId: caseRow.profileId,
        candidateProfileId: input.candidate.candidateProfileId,
        candidateCaseId: input.candidate.candidateCaseId,
        score: input.candidate.mutualScore,
        scoreBreakdown: JSON.stringify(input.candidate.breakdown),
        algorithmVersion: MATCHING_ALGORITHM_VERSION,
        status: "sent",
        approvedBy: principal.staffId,
        sentAt: now,
        createdAt: now,
      })
      .run();

    if (caseRow.state === "Active") {
      db.update(cases)
        .set({
          state: "MatchSuggested",
          version: caseRow.version + 1,
          updatedAt: now,
        })
        .where(and(eq(cases.id, caseRow.id), eq(cases.version, caseRow.version)))
        .run();

      db.insert(caseTransitions)
        .values({
          id: generateId(),
          caseId: caseRow.id,
          transitionId: "T22",
          fromState: "Active",
          toState: "MatchSuggested",
          actorType: "staff",
          actorId: principal.staffId,
          requestId: principal.requestId,
          createdAt: now,
        })
        .run();
    }

    enqueueNotificationInTx(principal, db, {
      accountId: caseRow.accountId,
      templateKey: "new_suggestion",
      channel: "in_app",
      vars: { ref: caseRow.refCode },
      now,
    });

    writeAuditInTx(principal, db, {
      action: "matching.suggestion_sent",
      entityType: "suggestion",
      entityId: suggestionId,
      caseId: caseRow.id,
      outcome: "success",
    });

    return { suggestionId };
  });
}

/**
 * Member views suggestions sent to their case (query budget <= 3).
 * Returns non-identifying summary ONLY until the pair reaches BothConsented/consented!
 */
export function listMemberSuggestions(
  principal: MemberPrincipal,
  caseId: string,
  options: { now?: number; db?: AppDb } = {},
): Array<{
  suggestionId: string;
  status: string;
  sentAt: number | null;
  summary: NonIdentifyingCandidateSummary;
}> {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  const caseRow = db
    .select()
    .from(cases)
    .where(and(eq(cases.id, caseId), eq(cases.accountId, principal.accountId)))
    .get();
  if (!caseRow) throw new NotFoundError("Case not found");

  const sugRows = db
    .select({
      suggestionId: suggestions.id,
      status: suggestions.status,
      sentAt: suggestions.sentAt,
      birthYm: profiles.birthYm,
      heightCm: profiles.heightCm,
      religionId: profiles.religionId,
      casteId: profiles.casteId,
      denominationId: profiles.denominationId,
      educationLevelId: profiles.educationLevelId,
      occupationId: profiles.occupationId,
      stateId: profiles.stateId,
    })
    .from(suggestions)
    .innerJoin(profiles, eq(suggestions.candidateProfileId, profiles.id))
    .where(
      and(
        eq(suggestions.caseId, caseId),
        inArray(suggestions.status, ["sent", "interested"]),
      ),
    )
    .all();

  const lookupIds = new Set<string>();
  for (const r of sugRows) {
    lookupIds.add(r.religionId);
    lookupIds.add(r.stateId);
    if (r.casteId) lookupIds.add(r.casteId);
    if (r.denominationId) lookupIds.add(r.denominationId);
    if (r.educationLevelId) lookupIds.add(r.educationLevelId);
    if (r.occupationId) lookupIds.add(r.occupationId);
  }

  const labelMap = new Map<string, string>();
  if (lookupIds.size > 0) {
    for (const item of db
      .select({ id: lookupItems.id, labelEn: lookupItems.labelEn })
      .from(lookupItems)
      .where(inArray(lookupItems.id, [...lookupIds]))
      .all()) {
      labelMap.set(item.id, item.labelEn);
    }
  }

  return sugRows.map((r) => ({
    suggestionId: r.suggestionId,
    status: r.status,
    sentAt: r.sentAt,
    summary: buildNonIdentifyingSummary({
      ageYears: approximateAgeFromBirthYm(r.birthYm, now),
      heightCm: r.heightCm,
      religionLabel: labelMap.get(r.religionId) ?? "Religion",
      communityLabel: r.casteId
        ? labelMap.get(r.casteId)
        : r.denominationId
          ? labelMap.get(r.denominationId)
          : null,
      educationLabel: r.educationLevelId ? labelMap.get(r.educationLevelId) : null,
      occupationLabel: r.occupationId ? labelMap.get(r.occupationId) : null,
      stateLabel: labelMap.get(r.stateId) ?? "India",
    }),
  }));
}

/**
 * Member responds to a sent suggestion:
 * - Interested -> T24 -> T25 CounterpartyFlagged (creates Introduction row + desk alert; B's case is NOT changed)
 * - Not interested -> passed -> T23 back to Active if no sent suggestions remain
 */
export function respondToSuggestion(
  principal: MemberPrincipal,
  suggestionId: string,
  interested: boolean,
  options: { now?: number; db?: AppDb } = {},
): { introductionId: string | null; caseState: CaseState } {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  return db.transaction(() => {
    const sug = db
      .select({
        suggestion: suggestions,
        caseRow: cases,
      })
      .from(suggestions)
      .innerJoin(cases, eq(suggestions.caseId, cases.id))
      .where(
        and(
          eq(suggestions.id, suggestionId),
          eq(cases.accountId, principal.accountId),
        ),
      )
      .get();

    if (!sug) throw new NotFoundError("Suggestion not found");
    if (sug.suggestion.status !== "sent") {
      throw new ConflictError("Suggestion has already been responded to");
    }

    if (!interested) {
      db.update(suggestions)
        .set({ status: "passed", respondedAt: now })
        .where(eq(suggestions.id, suggestionId))
        .run();

      const remaining = db
        .select({ id: suggestions.id })
        .from(suggestions)
        .where(and(eq(suggestions.caseId, sug.caseRow.id), eq(suggestions.status, "sent")))
        .limit(1)
        .get();

      let nextState = sug.caseRow.state as CaseState;
      if (!remaining && sug.caseRow.state === "MatchSuggested") {
        nextState = "Active";
        db.update(cases)
          .set({ state: "Active", version: sug.caseRow.version + 1, updatedAt: now })
          .where(eq(cases.id, sug.caseRow.id))
          .run();
        db.insert(caseTransitions)
          .values({
            id: generateId(),
            caseId: sug.caseRow.id,
            transitionId: "T23",
            fromState: "MatchSuggested",
            toState: "Active",
            actorType: "system",
            actorId: "suggestion-response",
            requestId: principal.requestId,
            createdAt: now,
          })
          .run();
      }
      return { introductionId: null, caseState: nextState };
    }

    // Interested: T24 -> MemberInterested, T25 -> CounterpartyFlagged
    const candidateCase = db
      .select()
      .from(cases)
      .where(eq(cases.id, sug.suggestion.candidateCaseId))
      .get();
    if (!candidateCase || candidateCase.state === "Closed") {
      throw new ConflictError("Candidate case is no longer available");
    }

    db.update(suggestions)
      .set({ status: "interested", respondedAt: now })
      .where(eq(suggestions.id, suggestionId))
      .run();

    const pairKey =
      sug.suggestion.profileId < sug.suggestion.candidateProfileId
        ? `${sug.suggestion.profileId}:${sug.suggestion.candidateProfileId}`
        : `${sug.suggestion.candidateProfileId}:${sug.suggestion.profileId}`;

    const introId = generateId();
    db.insert(introductions)
      .values({
        id: introId,
        suggestionId: sug.suggestion.id,
        aProfileId: sug.suggestion.profileId,
        bProfileId: sug.suggestion.candidateProfileId,
        aCaseId: sug.suggestion.caseId,
        bCaseId: sug.suggestion.candidateCaseId,
        pairKey,
        state: "flagged",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const fromState = sug.caseRow.state as CaseState;
    db.update(cases)
      .set({
        state: "CounterpartyFlagged",
        version: sug.caseRow.version + 1,
        updatedAt: now,
      })
      .where(eq(cases.id, sug.caseRow.id))
      .run();

    db.insert(caseTransitions)
      .values([
        {
          id: generateId(),
          caseId: sug.caseRow.id,
          transitionId: "T24",
          fromState,
          toState: "MemberInterested",
          actorType: "member",
          actorId: principal.accountId,
          requestId: principal.requestId,
          createdAt: now,
        },
        {
          id: generateId(),
          caseId: sug.caseRow.id,
          transitionId: "T25",
          fromState: "MemberInterested",
          toState: "CounterpartyFlagged",
          actorType: "system",
          actorId: "introduction-engine",
          requestId: principal.requestId,
          createdAt: now,
        },
      ])
      .run();

    db.insert(staffAlerts)
      .values({
        id: generateId(),
        kind: "member_interest",
        targetRole: "registration_desk",
        caseId: sug.caseRow.id,
        createdAt: now,
      })
      .run();

    // Template-only notification (zero counterparty PII)
    enqueueNotificationInTx(principal, db, {
      accountId: sug.caseRow.accountId,
      templateKey: "desk_will_call",
      channel: "in_app",
      vars: { ref: sug.caseRow.refCode },
      now,
    });

    writeAuditInTx(principal, db, {
      action: "matching.member_interested",
      entityType: "introduction",
      entityId: introId,
      caseId: sug.caseRow.id,
      outcome: "success",
    });

    return { introductionId: introId, caseState: "CounterpartyFlagged" };
  });
}

/**
 * Marks details shared for an introduction pair (P28).
 * Enforces that BOTH subject share_details consents exist (plus DB trigger trg_intro_require_both_consents)
 * and transitions BOTH A (T27) and B (T27b) to BothConsented.
 */
export function markIntroductionDetailsShared(
  principal: StaffPrincipal,
  input: {
    introductionId: string;
    aConsentId: string;
    bConsentId: string;
    now?: number;
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  db.transaction(() => {
    const intro = db
      .select()
      .from(introductions)
      .where(eq(introductions.id, input.introductionId))
      .get();
    if (!intro) throw new NotFoundError("Introduction not found");

    const caseA = db.select().from(cases).where(eq(cases.id, intro.aCaseId)).get()!;
    const caseB = db.select().from(cases).where(eq(cases.id, intro.bCaseId)).get()!;

    assertStaffPermission(principal, "P28", {
      assignedDeskId: caseA.assignedDeskId,
      assignedMatchmakerId: caseA.assignedMatchmakerId,
    });

    const cA = db
      .select()
      .from(consentRecords)
      .where(
        and(
          eq(consentRecords.id, input.aConsentId),
          eq(consentRecords.profileId, intro.aProfileId),
          eq(consentRecords.consentType, "share_details"),
          eq(consentRecords.scopeRef, intro.id),
          eq(consentRecords.status, "granted"),
        ),
      )
      .get();
    const cB = db
      .select()
      .from(consentRecords)
      .where(
        and(
          eq(consentRecords.id, input.bConsentId),
          eq(consentRecords.profileId, intro.bProfileId),
          eq(consentRecords.consentType, "share_details"),
          eq(consentRecords.scopeRef, intro.id),
          eq(consentRecords.status, "granted"),
        ),
      )
      .get();
    if (!cA || !cB) {
      throw new ConflictError("Granted subject share_details consents required for both parties");
    }

    // Parallel introduction cap A4: at most 1 active BothConsented/MeetingScheduled per profile
    const activeBIntros = db
      .select({ id: introductions.id })
      .from(introductions)
      .where(
        and(
          or(
            eq(introductions.aProfileId, intro.bProfileId),
            eq(introductions.bProfileId, intro.bProfileId),
          ),
          inArray(introductions.state, ["consented", "shared", "meeting"]),
        ),
      )
      .all()
      .filter((r) => r.id !== intro.id);
    if (activeBIntros.length >= 1) {
      throw new ConflictError("Counterparty already has an active consented introduction");
    }

    db.update(introductions)
      .set({
        state: "shared",
        aConsentId: input.aConsentId,
        bConsentId: input.bConsentId,
        detailsSharedAt: now,
        sharedBy: principal.staffId,
        updatedAt: now,
      })
      .where(eq(introductions.id, intro.id))
      .run();

    // T27 on A and T27b on B
    db.update(cases)
      .set({ state: "BothConsented", version: caseA.version + 1, updatedAt: now })
      .where(eq(cases.id, caseA.id))
      .run();
    db.update(cases)
      .set({ state: "BothConsented", version: caseB.version + 1, updatedAt: now })
      .where(eq(cases.id, caseB.id))
      .run();

    db.insert(caseTransitions)
      .values([
        {
          id: generateId(),
          caseId: caseA.id,
          transitionId: "T27",
          fromState: caseA.state,
          toState: "BothConsented",
          actorType: "staff",
          actorId: principal.staffId,
          requestId: principal.requestId,
          createdAt: now,
        },
        {
          id: generateId(),
          caseId: caseB.id,
          transitionId: "T27b",
          fromState: caseB.state,
          toState: "BothConsented",
          actorType: "staff",
          actorId: principal.staffId,
          requestId: principal.requestId,
          createdAt: now,
        },
      ])
      .run();

    enqueueNotificationInTx(principal, db, {
      accountId: caseA.accountId,
      templateKey: "desk_will_call",
      channel: "in_app",
      vars: { ref: caseA.refCode },
      now,
    });
    enqueueNotificationInTx(principal, db, {
      accountId: caseB.accountId,
      templateKey: "desk_will_call",
      channel: "in_app",
      vars: { ref: caseB.refCode },
      now,
    });

    writeAuditInTx(principal, db, {
      action: "introduction.details_shared",
      entityType: "introduction",
      entityId: intro.id,
      caseId: caseA.id,
      outcome: "success",
    });
  });
}

export function scheduleMeeting(
  principal: StaffPrincipal,
  input: {
    introductionId: string;
    scheduledAt: number;
    mode: "office" | "other_venue" | "video" | "phone";
    locationNote?: string | null;
    now?: number;
    db?: AppDb;
  },
): { meetingId: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  return db.transaction(() => {
    const intro = db
      .select()
      .from(introductions)
      .where(eq(introductions.id, input.introductionId))
      .get();
    if (!intro) throw new NotFoundError("Introduction not found");
    if (intro.state !== "shared" && intro.state !== "consented" && intro.state !== "meeting") {
      throw new ConflictError("Both parties must consent before scheduling a meeting");
    }

    const caseA = db.select().from(cases).where(eq(cases.id, intro.aCaseId)).get()!;
    const caseB = db.select().from(cases).where(eq(cases.id, intro.bCaseId)).get()!;

    assertStaffPermission(principal, "P29", {
      assignedDeskId: caseA.assignedDeskId,
      assignedMatchmakerId: caseA.assignedMatchmakerId,
    });

    const meetingId = generateId();
    const locationNoteEnc = input.locationNote
      ? encryptField("meetings", "location_note_enc", meetingId, input.locationNote)
      : null;

    db.insert(meetings)
      .values({
        id: meetingId,
        introductionId: intro.id,
        scheduledAt: input.scheduledAt,
        mode: input.mode,
        locationNoteEnc,
        arrangedBy: principal.staffId,
        status: "scheduled",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const isReschedule = intro.state === "meeting";
    db.update(introductions)
      .set({ state: "meeting", updatedAt: now })
      .where(eq(introductions.id, intro.id))
      .run();

    if (!isReschedule) {
      db.update(cases)
        .set({ state: "MeetingScheduled", version: caseA.version + 1, updatedAt: now })
        .where(eq(cases.id, caseA.id))
        .run();
      db.update(cases)
        .set({ state: "MeetingScheduled", version: caseB.version + 1, updatedAt: now })
        .where(eq(cases.id, caseB.id))
        .run();

      db.insert(caseTransitions)
        .values([
          {
            id: generateId(),
            caseId: caseA.id,
            transitionId: "T28",
            fromState: caseA.state,
            toState: "MeetingScheduled",
            actorType: "staff",
            actorId: principal.staffId,
            requestId: principal.requestId,
            createdAt: now,
          },
          {
            id: generateId(),
            caseId: caseB.id,
            transitionId: "T28",
            fromState: caseB.state,
            toState: "MeetingScheduled",
            actorType: "staff",
            actorId: principal.staffId,
            requestId: principal.requestId,
            createdAt: now,
          },
        ])
        .run();
    }

    return { meetingId };
  });
}

export function recordMeetingOutcome(
  principal: StaffPrincipal,
  input: {
    meetingId: string;
    aOutcome: "proceeding" | "not_proceeding" | "undecided";
    bOutcome: "proceeding" | "not_proceeding" | "undecided";
    outcomeNotes?: string | null;
    now?: number;
    db?: AppDb;
  },
): { closedMatched: boolean } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  return db.transaction(() => {
    const meeting = db.select().from(meetings).where(eq(meetings.id, input.meetingId)).get();
    if (!meeting) throw new NotFoundError("Meeting not found");

    const intro = db
      .select()
      .from(introductions)
      .where(eq(introductions.id, meeting.introductionId))
      .get()!;
    const caseA = db.select().from(cases).where(eq(cases.id, intro.aCaseId)).get()!;
    const caseB = db.select().from(cases).where(eq(cases.id, intro.bCaseId)).get()!;

    assertStaffPermission(principal, "P29", {
      assignedDeskId: caseA.assignedDeskId,
      assignedMatchmakerId: caseA.assignedMatchmakerId,
    });

    const outcomeNotesEnc = input.outcomeNotes
      ? encryptField("meetings", "outcome_notes_enc", meeting.id, input.outcomeNotes)
      : null;

    db.update(meetings)
      .set({
        status: "held",
        aOutcome: input.aOutcome,
        bOutcome: input.bOutcome,
        outcomeNotesEnc,
        updatedAt: now,
      })
      .where(eq(meetings.id, meeting.id))
      .run();

    const bothProceed = input.aOutcome === "proceeding" && input.bOutcome === "proceeding";
    if (bothProceed) {
      db.update(introductions)
        .set({ state: "closed", closeReason: "matched", closedAt: now, updatedAt: now })
        .where(eq(introductions.id, intro.id))
        .run();

      for (const c of [caseA, caseB]) {
        db.update(cases)
          .set({
            state: "Closed",
            closedOutcome: "Matched",
            closedReasonCode: "matched",
            closedAt: now,
            version: c.version + 1,
            updatedAt: now,
          })
          .where(eq(cases.id, c.id))
          .run();

        db.update(profiles)
          .set({ isMatchable: 0, updatedAt: now })
          .where(eq(profiles.id, c.profileId))
          .run();

        db.insert(caseTransitions)
          .values({
            id: generateId(),
            caseId: c.id,
            transitionId: "T31",
            fromState: c.state,
            toState: "Closed",
            closedOutcome: "Matched",
            actorType: "staff",
            actorId: principal.staffId,
            requestId: principal.requestId,
            createdAt: now,
          })
          .run();

        // Withdraw all other open suggestions/introductions for matched profiles (T31)
        db.update(suggestions)
          .set({ status: "withdrawn", respondedAt: now })
          .where(
            and(
              or(
                eq(suggestions.profileId, c.profileId),
                eq(suggestions.candidateProfileId, c.profileId),
              ),
              inArray(suggestions.status, ["proposed", "sent"]),
            ),
          )
          .run();
      }
      return { closedMatched: true };
    }

    if (input.aOutcome === "not_proceeding" || input.bOutcome === "not_proceeding") {
      db.update(introductions)
        .set({ state: "closed", closeReason: "not_proceeding", closedAt: now, updatedAt: now })
        .where(eq(introductions.id, intro.id))
        .run();

      for (const c of [caseA, caseB]) {
        const hasSent = db
          .select({ id: suggestions.id })
          .from(suggestions)
          .where(and(eq(suggestions.caseId, c.id), eq(suggestions.status, "sent")))
          .limit(1)
          .get();
        const nextState = hasSent ? "MatchSuggested" : "Active";
        db.update(cases)
          .set({ state: nextState, version: c.version + 1, updatedAt: now })
          .where(eq(cases.id, c.id))
          .run();
        db.insert(caseTransitions)
          .values({
            id: generateId(),
            caseId: c.id,
            transitionId: "T32",
            fromState: c.state,
            toState: nextState,
            actorType: "staff",
            actorId: principal.staffId,
            requestId: principal.requestId,
            createdAt: now,
          })
          .run();
      }
    }

    return { closedMatched: false };
  });
}
