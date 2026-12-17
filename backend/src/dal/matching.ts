import type { Db } from "mongodb";
import { asBuffer, getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import {
  buildNonIdentifyingSummary,
  MATCHING_ALGORITHM_VERSION,
  rankMutualCandidates,
  type MatchPreferencesInput,
  type MatchProfileInput,
  type NonIdentifyingCandidateSummary,
  type RankedCandidate,
} from "@/domain/matching";
import { computeAgeYears, type CaseState } from "@/domain/stateMachine";
import { sharedCache } from "@/services/cache";
import { decryptField, encryptField, generateId } from "@/services/crypto";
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

function decryptHoroscopeFields(
  bio:
    | {
        profileId: string;
        gotraEnc?: unknown;
        nakshatraEnc?: unknown;
        rashiEnc?: unknown;
        doshamEnc?: unknown;
      }
    | null
    | undefined,
): MatchProfileInput["horoscope"] | undefined {
  if (!bio) return undefined;
  const dec = (col: string, val: unknown): string | null => {
    if (!val) return null;
    try {
      return decryptField("profile_biodata", col, bio.profileId, asBuffer(val as Buffer));
    } catch {
      return null;
    }
  };
  const gotra = dec("gotra_enc", bio.gotraEnc);
  const nakshatra = dec("nakshatra_enc", bio.nakshatraEnc);
  const rashi = dec("rashi_enc", bio.rashiEnc);
  const dosham = dec("dosham_enc", bio.doshamEnc);
  if (!gotra && !nakshatra && !rashi && !dosham) return undefined;
  return { gotra, nakshatra, rashi, dosham };
}

export async function findAndRankMatches(
  principal: StaffPrincipal,
  caseId: string,
  options: { now?: number; limit?: number; db?: Db } = {},
): Promise<RankedCandidate[]> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  const caseA = await cols.cases.findOne({ id: caseId });
  if (!caseA) throw new NotFoundError("Matchable case or preferences not found");

  const profileA = await cols.profiles.findOne({ id: caseA.profileId });
  const prefsA = profileA
    ? await cols.partnerPreferences.findOne({ profileId: profileA.id })
    : null;
  if (!profileA || !prefsA) {
    throw new NotFoundError("Matchable case or preferences not found");
  }
  const biodataA = await cols.profileBiodata.findOne({ profileId: profileA.id });

  assertStaffPermission(principal, "P25", {
    assignedDeskId: caseA.assignedDeskId,
    assignedMatchmakerId: caseA.assignedMatchmakerId,
  });

  if (profileA.isMatchable !== 1 || profileA.pausedAt !== null) {
    throw new ConflictError("Profile is not currently matchable");
  }

  let eduRanksList = sharedCache.get<Array<[string, number]>>("lookup:education_ranks");
  if (!eduRanksList) {
    const items = await cols.lookupItems.findAll(
      { listKey: "education_level" },
      { projection: { id: 1, rank: 1 } },
    );
    eduRanksList = items.map((item) => [item.id, item.rank]);
    sharedCache.set("lookup:education_ranks", eduRanksList);
  }
  const eduRanks = new Map<string, number>(eduRanksList);

  const oppositeGender = profileA.gender === "male" ? "female" : "male";
  const ist = new Date(now + 5.5 * 60 * 60 * 1000);
  const curYear = ist.getUTCFullYear();
  const curMonth = ist.getUTCMonth() + 1;
  const maxBirthYm = (curYear - prefsA.ageMin) * 100 + curMonth;
  const minBirthYm = (curYear - prefsA.ageMax - 1) * 100 + curMonth;

  const [existingSugs, confirmedDups] = await Promise.all([
    cols.suggestions.findAll(
      { $or: [{ profileId: profileA.id }, { candidateProfileId: profileA.id }] },
      { projection: { profileId: 1, candidateProfileId: 1 } },
    ),
    cols.duplicateFlags.findAll(
      {
        status: "confirmed",
        $or: [{ profileId: profileA.id }, { otherProfileId: profileA.id }],
      },
      { projection: { profileId: 1, otherProfileId: 1 } },
    ),
  ]);

  const excludedIds = new Set<string>([profileA.id]);
  for (const s of existingSugs) {
    excludedIds.add(s.profileId === profileA.id ? s.candidateProfileId : s.profileId);
  }
  for (const d of confirmedDups) {
    excludedIds.add(d.profileId === profileA.id ? d.otherProfileId : d.profileId);
  }

  const candidateProfiles = await cols.profiles.findAll(
    {
      isMatchable: 1,
      pausedAt: null,
      deletedAt: null,
      gender: oppositeGender,
      accountId: { $ne: profileA.accountId },
      id: { $nin: [...excludedIds] },
      birthYm: { $gte: minBirthYm, $lte: maxBirthYm },
    },
    { limit: 2000 },
  );

  const candIds = candidateProfiles.map((p) => p.id);
  const [candCases, candPrefs, candBiodatas] =
    candIds.length > 0
      ? await Promise.all([
          cols.cases.findAll(
            { profileId: { $in: candIds }, state: { $ne: "Closed" } },
            { projection: { id: 1, profileId: 1 } },
          ),
          cols.partnerPreferences.findAll({ profileId: { $in: candIds } }),
          cols.profileBiodata.findAll({ profileId: { $in: candIds } }),
        ])
      : [[], [], []];

  const caseByProfile = new Map(candCases.map((c) => [c.profileId, c.id]));
  const prefsByProfile = new Map(candPrefs.map((p) => [p.profileId, p]));
  const bioByProfile = new Map(candBiodatas.map((b) => [b.profileId, b]));

  const aDobIso = decryptField("profiles", "dob_enc", profileA.id, asBuffer(profileA.dobEnc));
  const aInput: MatchProfileInput = {
    profileId: profileA.id,
    caseId: caseA.id,
    accountId: profileA.accountId,
    gender: profileA.gender as "male" | "female",
    ageYears: computeAgeYears(aDobIso, now),
    birthYm: profileA.birthYm,
    heightCm: profileA.heightCm,
    maritalStatus: profileA.maritalStatus,
    religionId: profileA.religionId,
    casteId: profileA.casteId,
    subCasteId: profileA.subCasteId,
    denominationId: profileA.denominationId,
    cityId: profileA.cityId,
    stateId: profileA.stateId,
    educationLevelRank: profileA.educationLevelId
      ? (eduRanks.get(profileA.educationLevelId) ?? null)
      : null,
    occupationId: profileA.occupationId,
    diet: profileA.diet,
    motherTongueId: profileA.motherTongueId,
    languagesKnown: parseJsonArray(biodataA?.languagesKnown),
    smoking: profileA.smoking,
    drinking: profileA.drinking,
    activatedAt: profileA.activatedAt ?? profileA.createdAt,
    horoscope: decryptHoroscopeFields(biodataA),
  };

  const aPrefs: MatchPreferencesInput = {
    ageMin: prefsA.ageMin,
    ageMax: prefsA.ageMax,
    heightMinCm: prefsA.heightMinCm,
    heightMaxCm: prefsA.heightMaxCm,
    maritalStatuses: parseJsonArray(prefsA.maritalStatuses),
    religionIds: parseJsonArray(prefsA.religionIds),
    casteIds: parseJsonArray(prefsA.casteIds),
    denominationIds: parseJsonArray(prefsA.denominationIds),
    educationMinRank: prefsA.educationMinRank,
    occupationIds: parseJsonArray(prefsA.occupationIds),
    stateIds: parseJsonArray(prefsA.stateIds),
    cityIds: parseJsonArray(prefsA.cityIds),
    diets: parseJsonArray(prefsA.diets),
    strictFlags: JSON.parse(prefsA.strictFlags) as MatchPreferencesInput["strictFlags"],
  };

  const candidateInputs: Array<{ profile: MatchProfileInput; prefs: MatchPreferencesInput }> = [];
  for (const prof of candidateProfiles) {
    const cCaseId = caseByProfile.get(prof.id);
    const cPrefs = prefsByProfile.get(prof.id);
    if (!cCaseId || !cPrefs) continue;
    const cBio = bioByProfile.get(prof.id);

    const birthYear = Math.floor(prof.birthYm / 100);
    const birthMonth = prof.birthYm % 100;
    const isBoundary =
      birthMonth === curMonth ||
      birthYear === curYear - prefsA.ageMin ||
      birthYear === curYear - prefsA.ageMax;

    const ageYears = isBoundary
      ? computeAgeYears(
          decryptField("profiles", "dob_enc", prof.id, asBuffer(prof.dobEnc)),
          now,
        )
      : approximateAgeFromBirthYm(prof.birthYm, now);

    candidateInputs.push({
      profile: {
        profileId: prof.id,
        caseId: cCaseId,
        accountId: prof.accountId,
        gender: prof.gender as "male" | "female",
        ageYears,
        birthYm: prof.birthYm,
        heightCm: prof.heightCm,
        maritalStatus: prof.maritalStatus,
        religionId: prof.religionId,
        casteId: prof.casteId,
        subCasteId: prof.subCasteId,
        denominationId: prof.denominationId,
        cityId: prof.cityId,
        stateId: prof.stateId,
        educationLevelRank: prof.educationLevelId
          ? (eduRanks.get(prof.educationLevelId) ?? null)
          : null,
        occupationId: prof.occupationId,
        diet: prof.diet,
        motherTongueId: prof.motherTongueId,
        languagesKnown: parseJsonArray(cBio?.languagesKnown),
        smoking: prof.smoking,
        drinking: prof.drinking,
        activatedAt: prof.activatedAt ?? prof.createdAt,
        horoscope: decryptHoroscopeFields(cBio),
      },
      prefs: {
        ageMin: cPrefs.ageMin,
        ageMax: cPrefs.ageMax,
        heightMinCm: cPrefs.heightMinCm,
        heightMaxCm: cPrefs.heightMaxCm,
        maritalStatuses: parseJsonArray(cPrefs.maritalStatuses),
        religionIds: parseJsonArray(cPrefs.religionIds),
        casteIds: parseJsonArray(cPrefs.casteIds),
        denominationIds: parseJsonArray(cPrefs.denominationIds),
        educationMinRank: cPrefs.educationMinRank,
        occupationIds: parseJsonArray(cPrefs.occupationIds),
        stateIds: parseJsonArray(cPrefs.stateIds),
        cityIds: parseJsonArray(cPrefs.cityIds),
        diets: parseJsonArray(cPrefs.diets),
        strictFlags: JSON.parse(cPrefs.strictFlags) as MatchPreferencesInput["strictFlags"],
      },
    });
  }

  return rankMutualCandidates(aInput, aPrefs, candidateInputs, options.limit ?? 50);
}

export async function approveAndSendSuggestion(
  principal: StaffPrincipal,
  input: {
    caseId: string;
    candidate: RankedCandidate;
    now?: number;
    db?: Db;
  },
): Promise<{ suggestionId: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const caseRow = await txCols.cases.findOne({ id: input.caseId });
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
    await txCols.suggestions.insertOne({
      _id: suggestionId,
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
      respondedAt: null,
      createdAt: now,
    });

    if (caseRow.state === "Active") {
      await txCols.cases.updateOne(
        { id: caseRow.id, version: caseRow.version },
        {
          $set: {
            state: "MatchSuggested",
            version: caseRow.version + 1,
            updatedAt: now,
          },
        },
      );

      const tId = generateId();
      await txCols.caseTransitions.insertOne({
        _id: tId,
        id: tId,
        caseId: caseRow.id,
        transitionId: "T22",
        fromState: "Active",
        toState: "MatchSuggested",
        closedOutcome: null,
        actorType: "staff",
        actorId: principal.staffId,
        reasonCode: null,
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      });
    }

    await enqueueNotificationInTx(principal, txDb, {
      accountId: caseRow.accountId,
      templateKey: "new_suggestion",
      channel: "in_app",
      vars: { ref: caseRow.refCode },
      now,
    });

    await writeAuditInTx(principal, txDb, {
      action: "matching.suggestion_sent",
      entityType: "suggestion",
      entityId: suggestionId,
      caseId: caseRow.id,
      outcome: "success",
    });

    return { suggestionId };
  }, db);
}

export async function listMemberSuggestions(
  principal: MemberPrincipal,
  caseId: string,
  options: { now?: number; db?: Db; skipCaseCheck?: boolean; preloadedLabelMap?: Map<string, string> } = {},
): Promise<
  Array<{
    suggestionId: string;
    status: string;
    sentAt: number | null;
    summary: NonIdentifyingCandidateSummary;
  }>
> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  if (!options.skipCaseCheck) {
    const caseRow = await cols.cases.findOne({ id: caseId, accountId: principal.accountId });
    if (!caseRow) throw new NotFoundError("Case not found");
  }

  const sugDocs = await cols.suggestions.findAll({
    caseId,
    status: { $in: ["sent", "interested"] },
  });
  if (sugDocs.length === 0) return [];

  const candProfileIds = [...new Set(sugDocs.map((s) => s.candidateProfileId))];
  const candProfiles = await cols.profiles.findAll({ id: { $in: candProfileIds } });
  const profMap = new Map(candProfiles.map((p) => [p.id, p]));

  const labelMap = options.preloadedLabelMap ?? new Map<string, string>();
  if (!options.preloadedLabelMap) {
    const lookupIds = new Set<string>();
    for (const p of candProfiles) {
      lookupIds.add(p.religionId);
      lookupIds.add(p.stateId);
      if (p.casteId) lookupIds.add(p.casteId);
      if (p.denominationId) lookupIds.add(p.denominationId);
      if (p.educationLevelId) lookupIds.add(p.educationLevelId);
      if (p.occupationId) lookupIds.add(p.occupationId);
    }

    if (lookupIds.size > 0) {
      const items = await cols.lookupItems.findAll(
        { id: { $in: [...lookupIds] } },
        { projection: { id: 1, labelEn: 1 } },
      );
      for (const item of items) {
        labelMap.set(item.id, item.labelEn);
      }
    }
  }

  return sugDocs
    .map((s) => {
      const p = profMap.get(s.candidateProfileId);
      if (!p) return null;
      return {
        suggestionId: s.id,
        status: s.status,
        sentAt: s.sentAt,
        summary: buildNonIdentifyingSummary({
          ageYears: approximateAgeFromBirthYm(p.birthYm, now),
          heightCm: p.heightCm,
          religionLabel: labelMap.get(p.religionId) ?? "Religion",
          communityLabel: p.casteId
            ? labelMap.get(p.casteId)
            : p.denominationId
              ? labelMap.get(p.denominationId)
              : null,
          educationLabel: p.educationLevelId ? labelMap.get(p.educationLevelId) : null,
          occupationLabel: p.occupationId ? labelMap.get(p.occupationId) : null,
          stateLabel: labelMap.get(p.stateId) ?? "India",
        }),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

export async function respondToSuggestion(
  principal: MemberPrincipal,
  suggestionId: string,
  interested: boolean,
  options: { now?: number; db?: Db } = {},
): Promise<{ introductionId: string | null; caseState: CaseState }> {
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const sug = await txCols.suggestions.findOne({ id: suggestionId });
    if (!sug) throw new NotFoundError("Suggestion not found");

    const caseRow = await txCols.cases.findOne({
      id: sug.caseId,
      accountId: principal.accountId,
    });
    if (!caseRow) throw new NotFoundError("Suggestion not found");

    if (sug.status !== "sent") {
      throw new ConflictError("Suggestion has already been responded to");
    }

    if (!interested) {
      await txCols.suggestions.updateOne(
        { id: suggestionId },
        { $set: { status: "passed", respondedAt: now } },
      );

      const remaining = await txCols.suggestions.findOne(
        { caseId: caseRow.id, status: "sent" },
        { projection: { id: 1 } },
      );

      let nextState = caseRow.state as CaseState;
      if (!remaining && caseRow.state === "MatchSuggested") {
        nextState = "Active";
        await txCols.cases.updateOne(
          { id: caseRow.id },
          { $set: { state: "Active", version: caseRow.version + 1, updatedAt: now } },
        );
        const tId = generateId();
        await txCols.caseTransitions.insertOne({
          _id: tId,
          id: tId,
          caseId: caseRow.id,
          transitionId: "T23",
          fromState: "MatchSuggested",
          toState: "Active",
          closedOutcome: null,
          actorType: "system",
          actorId: "suggestion-response",
          reasonCode: null,
          notesEnc: null,
          requestId: principal.requestId,
          createdAt: now,
        });
      }
      return { introductionId: null, caseState: nextState };
    }

    const candidateCase = await txCols.cases.findOne({ id: sug.candidateCaseId });
    if (!candidateCase || candidateCase.state === "Closed") {
      throw new ConflictError("Candidate case is no longer available");
    }

    await txCols.suggestions.updateOne(
      { id: suggestionId },
      { $set: { status: "interested", respondedAt: now } },
    );

    const pairKey =
      sug.profileId < sug.candidateProfileId
        ? `${sug.profileId}:${sug.candidateProfileId}`
        : `${sug.candidateProfileId}:${sug.profileId}`;

    const introId = generateId();
    try {
      await txCols.introductions.insertOne({
        _id: introId,
        id: introId,
        suggestionId: sug.id,
        aProfileId: sug.profileId,
        bProfileId: sug.candidateProfileId,
        aCaseId: sug.caseId,
        bCaseId: sug.candidateCaseId,
        pairKey,
        state: "flagged",
        aConsentId: null,
        bConsentId: null,
        detailsSharedAt: null,
        sharedBy: null,
        closeReason: null,
        createdAt: now,
        updatedAt: now,
        closedAt: null,
      });
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: number }).code === 11000
      ) {
        throw new ConflictError("An introduction for this pair already exists");
      }
      throw err;
    }

    const fromState = caseRow.state as CaseState;
    await txCols.cases.updateOne(
      { id: caseRow.id },
      {
        $set: {
          state: "CounterpartyFlagged",
          version: caseRow.version + 1,
          updatedAt: now,
        },
      },
    );

    const t24Id = generateId();
    const t25Id = generateId();
    await txCols.caseTransitions.insertMany([
      {
        _id: t24Id,
        id: t24Id,
        caseId: caseRow.id,
        transitionId: "T24",
        fromState,
        toState: "MemberInterested",
        closedOutcome: null,
        actorType: "member",
        actorId: principal.accountId,
        reasonCode: null,
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      },
      {
        _id: t25Id,
        id: t25Id,
        caseId: caseRow.id,
        transitionId: "T25",
        fromState: "MemberInterested",
        toState: "CounterpartyFlagged",
        closedOutcome: null,
        actorType: "system",
        actorId: "introduction-engine",
        reasonCode: null,
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      },
    ]);

    const alertId = generateId();
    await txCols.staffAlerts.insertOne({
      _id: alertId,
      id: alertId,
      kind: "member_interest",
      targetRole: "registration_desk",
      caseId: caseRow.id,
      staffUserId: null,
      createdAt: now,
      acknowledgedBy: null,
      acknowledgedAt: null,
    });

    await enqueueNotificationInTx(principal, txDb, {
      accountId: caseRow.accountId,
      templateKey: "desk_will_call",
      channel: "in_app",
      vars: { ref: caseRow.refCode },
      now,
    });

    await writeAuditInTx(principal, txDb, {
      action: "matching.member_interested",
      entityType: "introduction",
      entityId: introId,
      caseId: caseRow.id,
      outcome: "success",
    });

    return { introductionId: introId, caseState: "CounterpartyFlagged" };
  }, db);
}

export async function markIntroductionDetailsShared(
  principal: StaffPrincipal,
  input: {
    introductionId: string;
    aConsentId: string;
    bConsentId: string;
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const intro = await txCols.introductions.findOne({ id: input.introductionId });
    if (!intro) throw new NotFoundError("Introduction not found");

    const caseA = (await txCols.cases.findOne({ id: intro.aCaseId }))!;
    const caseB = (await txCols.cases.findOne({ id: intro.bCaseId }))!;

    assertStaffPermission(principal, "P28", {
      assignedDeskId: caseA.assignedDeskId,
      assignedMatchmakerId: caseA.assignedMatchmakerId,
    });

    const [cA, cB] = await Promise.all([
      txCols.consentRecords.findOne({
        id: input.aConsentId,
        profileId: intro.aProfileId,
        consentType: "share_details",
        scopeRef: intro.id,
        status: "granted",
      }),
      txCols.consentRecords.findOne({
        id: input.bConsentId,
        profileId: intro.bProfileId,
        consentType: "share_details",
        scopeRef: intro.id,
        status: "granted",
      }),
    ]);

    if (!cA || !cB) {
      throw new ConflictError("Granted subject share_details consents required for both parties");
    }

    const activeBIntros = (
      await txCols.introductions.findAll(
        {
          $or: [{ aProfileId: intro.bProfileId }, { bProfileId: intro.bProfileId }],
          state: { $in: ["consented", "shared", "meeting"] },
        },
        { projection: { id: 1 } },
      )
    ).filter((r) => r.id !== intro.id);

    if (activeBIntros.length >= 1) {
      throw new ConflictError("Counterparty already has an active consented introduction");
    }

    await txCols.introductions.updateOne(
      { id: intro.id },
      {
        $set: {
          state: "shared",
          aConsentId: input.aConsentId,
          bConsentId: input.bConsentId,
          detailsSharedAt: now,
          sharedBy: principal.staffId,
          updatedAt: now,
        },
      },
    );

    await txCols.cases.updateOne(
      { id: caseA.id },
      { $set: { state: "BothConsented", version: caseA.version + 1, updatedAt: now } },
    );
    await txCols.cases.updateOne(
      { id: caseB.id },
      { $set: { state: "BothConsented", version: caseB.version + 1, updatedAt: now } },
    );

    const tAId = generateId();
    const tBId = generateId();
    await txCols.caseTransitions.insertMany([
      {
        _id: tAId,
        id: tAId,
        caseId: caseA.id,
        transitionId: "T27",
        fromState: caseA.state,
        toState: "BothConsented",
        closedOutcome: null,
        actorType: "staff",
        actorId: principal.staffId,
        reasonCode: null,
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      },
      {
        _id: tBId,
        id: tBId,
        caseId: caseB.id,
        transitionId: "T27b",
        fromState: caseB.state,
        toState: "BothConsented",
        closedOutcome: null,
        actorType: "staff",
        actorId: principal.staffId,
        reasonCode: null,
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      },
    ]);

    await enqueueNotificationInTx(principal, txDb, {
      accountId: caseA.accountId,
      templateKey: "desk_will_call",
      channel: "in_app",
      vars: { ref: caseA.refCode },
      now,
    });
    await enqueueNotificationInTx(principal, txDb, {
      accountId: caseB.accountId,
      templateKey: "desk_will_call",
      channel: "in_app",
      vars: { ref: caseB.refCode },
      now,
    });

    await writeAuditInTx(principal, txDb, {
      action: "introduction.details_shared",
      entityType: "introduction",
      entityId: intro.id,
      caseId: caseA.id,
      outcome: "success",
    });
  }, db);
}

export async function scheduleMeeting(
  principal: StaffPrincipal,
  input: {
    introductionId: string;
    scheduledAt: number;
    mode: "office" | "other_venue" | "video" | "phone";
    locationNote?: string | null;
    now?: number;
    db?: Db;
  },
): Promise<{ meetingId: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const intro = await txCols.introductions.findOne({ id: input.introductionId });
    if (!intro) throw new NotFoundError("Introduction not found");
    if (intro.state !== "shared" && intro.state !== "consented" && intro.state !== "meeting") {
      throw new ConflictError("Both parties must consent before scheduling a meeting");
    }

    const caseA = (await txCols.cases.findOne({ id: intro.aCaseId }))!;
    const caseB = (await txCols.cases.findOne({ id: intro.bCaseId }))!;

    assertStaffPermission(principal, "P29", {
      assignedDeskId: caseA.assignedDeskId,
      assignedMatchmakerId: caseA.assignedMatchmakerId,
    });

    const meetingId = generateId();
    const locationNoteEnc = input.locationNote
      ? encryptField("meetings", "location_note_enc", meetingId, input.locationNote)
      : null;

    await txCols.meetings.insertOne({
      _id: meetingId,
      id: meetingId,
      introductionId: intro.id,
      scheduledAt: input.scheduledAt,
      mode: input.mode,
      locationNoteEnc,
      arrangedBy: principal.staffId,
      status: "scheduled",
      aOutcome: null,
      bOutcome: null,
      outcomeNotesEnc: null,
      followUpAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const isReschedule = intro.state === "meeting";
    await txCols.introductions.updateOne(
      { id: intro.id },
      { $set: { state: "meeting", updatedAt: now } },
    );

    if (!isReschedule) {
      await txCols.cases.updateOne(
        { id: caseA.id },
        { $set: { state: "MeetingScheduled", version: caseA.version + 1, updatedAt: now } },
      );
      await txCols.cases.updateOne(
        { id: caseB.id },
        { $set: { state: "MeetingScheduled", version: caseB.version + 1, updatedAt: now } },
      );

      const tAId = generateId();
      const tBId = generateId();
      await txCols.caseTransitions.insertMany([
        {
          _id: tAId,
          id: tAId,
          caseId: caseA.id,
          transitionId: "T28",
          fromState: caseA.state,
          toState: "MeetingScheduled",
          closedOutcome: null,
          actorType: "staff",
          actorId: principal.staffId,
          reasonCode: null,
          notesEnc: null,
          requestId: principal.requestId,
          createdAt: now,
        },
        {
          _id: tBId,
          id: tBId,
          caseId: caseB.id,
          transitionId: "T28",
          fromState: caseB.state,
          toState: "MeetingScheduled",
          closedOutcome: null,
          actorType: "staff",
          actorId: principal.staffId,
          reasonCode: null,
          notesEnc: null,
          requestId: principal.requestId,
          createdAt: now,
        },
      ]);
    }

    const whenStr = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(input.scheduledAt));
    const modeLabel =
      input.mode === "office"
        ? "Matrimonial Office"
        : input.mode === "other_venue"
          ? "Family Venue"
          : input.mode === "video"
            ? "Video Call"
            : "Phone Call";
    const noteText = input.locationNote?.trim() ? ` (${input.locationNote.trim()})` : "";
    const msg = `Mutual Acceptance Office Visit scheduled for ${whenStr} via ${modeLabel}${noteText}.`;

    await Promise.all([
      enqueueNotificationInTx(principal, txDb, {
        accountId: caseA.accountId,
        templateKey: "stage2_unlocked",
        channel: "in_app",
        vars: { ref: msg },
        now,
      }),
      enqueueNotificationInTx(principal, txDb, {
        accountId: caseB.accountId,
        templateKey: "stage2_unlocked",
        channel: "in_app",
        vars: { ref: msg },
        now,
      }),
    ]);

    return { meetingId };
  }, db);
}

export async function recordMeetingOutcome(
  principal: StaffPrincipal,
  input: {
    meetingId: string;
    aOutcome: "proceeding" | "not_proceeding" | "undecided";
    bOutcome: "proceeding" | "not_proceeding" | "undecided";
    outcomeNotes?: string | null;
    now?: number;
    db?: Db;
  },
): Promise<{ closedMatched: boolean }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const meeting = await txCols.meetings.findOne({ id: input.meetingId });
    if (!meeting) throw new NotFoundError("Meeting not found");

    const intro = (await txCols.introductions.findOne({ id: meeting.introductionId }))!;
    const caseA = (await txCols.cases.findOne({ id: intro.aCaseId }))!;
    const caseB = (await txCols.cases.findOne({ id: intro.bCaseId }))!;

    assertStaffPermission(principal, "P29", {
      assignedDeskId: caseA.assignedDeskId,
      assignedMatchmakerId: caseA.assignedMatchmakerId,
    });

    const outcomeNotesEnc = input.outcomeNotes
      ? encryptField("meetings", "outcome_notes_enc", meeting.id, input.outcomeNotes)
      : null;

    await txCols.meetings.updateOne(
      { id: meeting.id },
      {
        $set: {
          status: "held",
          aOutcome: input.aOutcome,
          bOutcome: input.bOutcome,
          outcomeNotesEnc,
          updatedAt: now,
        },
      },
    );

    const bothProceed = input.aOutcome === "proceeding" && input.bOutcome === "proceeding";
    if (bothProceed) {
      await txCols.introductions.updateOne(
        { id: intro.id },
        { $set: { state: "closed", closeReason: "matched", closedAt: now, updatedAt: now } },
      );

      for (const c of [caseA, caseB]) {
        await txCols.cases.updateOne(
          { id: c.id },
          {
            $set: {
              state: "Closed",
              closedOutcome: "Matched",
              closedReasonCode: "matched",
              closedAt: now,
              version: c.version + 1,
              updatedAt: now,
            },
          },
        );

        await txCols.profiles.updateOne(
          { id: c.profileId },
          { $set: { isMatchable: 0, showcasePublic: 0, updatedAt: now } },
        );

        const tId = generateId();
        await txCols.caseTransitions.insertOne({
          _id: tId,
          id: tId,
          caseId: c.id,
          transitionId: "T31",
          fromState: c.state,
          toState: "Closed",
          closedOutcome: "Matched",
          actorType: "staff",
          actorId: principal.staffId,
          reasonCode: null,
          notesEnc: null,
          requestId: principal.requestId,
          createdAt: now,
        });

        await txCols.suggestions.updateMany(
          {
            $or: [{ profileId: c.profileId }, { candidateProfileId: c.profileId }],
            status: { $in: ["proposed", "sent", "requested", "notified", "pending"] },
          },
          { $set: { status: "withdrawn", respondedAt: now } },
        );

        await Promise.all([
          txCols.profileShortlists.deleteMany({
            $or: [{ profileId: c.profileId }, { targetProfileId: c.profileId }],
          }),
          txCols.profileViews.deleteMany({
            $or: [{ viewerProfileId: c.profileId }, { targetProfileId: c.profileId }],
          }),
          enqueueNotificationInTx(principal, txDb, {
            accountId: c.accountId,
            templateKey: "match_confirmed",
            channel: "in_app",
            vars: { ref: c.refCode },
            now,
          }),
        ]);
      }
      return { closedMatched: true };
    }

    if (input.aOutcome === "not_proceeding" || input.bOutcome === "not_proceeding") {
      await txCols.introductions.updateOne(
        { id: intro.id },
        { $set: { state: "closed", closeReason: "not_proceeding", closedAt: now, updatedAt: now } },
      );

      await txCols.suggestions.updateMany(
        {
          $or: [
            { id: intro.suggestionId },
            { profileId: intro.aProfileId, candidateProfileId: intro.bProfileId },
            { profileId: intro.bProfileId, candidateProfileId: intro.aProfileId },
          ],
          status: "mutual_acceptance",
        },
        { $set: { status: "rejected", memberResponse: "rejected", respondedAt: now } },
      );

      for (const c of [caseA, caseB]) {
        const hasSent = await txCols.suggestions.findOne(
          { caseId: c.id, status: "sent" },
          { projection: { id: 1 } },
        );
        const nextState = hasSent ? "MatchSuggested" : "Active";
        await txCols.cases.updateOne(
          { id: c.id },
          { $set: { state: nextState, version: c.version + 1, updatedAt: now } },
        );
        await txCols.profiles.updateOne(
          { id: c.profileId, deletedAt: null },
          { $set: { isMatchable: 1, updatedAt: now } },
        );
        const tId = generateId();
        await txCols.caseTransitions.insertOne({
          _id: tId,
          id: tId,
          caseId: c.id,
          transitionId: "T32",
          fromState: c.state,
          toState: nextState,
          closedOutcome: null,
          actorType: "staff",
          actorId: principal.staffId,
          reasonCode: null,
          notesEnc: null,
          requestId: principal.requestId,
          createdAt: now,
        });
        await enqueueNotificationInTx(principal, txDb, {
          accountId: c.accountId,
          templateKey: "match_rejected",
          channel: "in_app",
          vars: { ref: c.refCode },
          now,
        });
      }
    }

    return { closedMatched: false };
  }, db);
}
