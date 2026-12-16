import type { Db } from "mongodb";
import { getEnv } from "@/config/env";
import { asBuffer, getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import {
  computeAgeYears,
  extractBirthYm,
  isEdgeAllowed,
  isMatchableState,
  type CaseState,
  type ClosedOutcome,
  type TransitionId,
} from "@/domain/stateMachine";
import {
  decryptField,
  encryptField,
  generateCaseRef,
  generateId,
  hmacKeyedHash,
  normalizePhoneIN,
  phoneLast4,
} from "@/services/crypto";
import { signFileAccessUrl } from "@/services/uploadPipeline";
import { writeAuditInTx } from "./audit";
import { getLatestConsentStatus, recordConsent } from "./consents";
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

async function getMinAgeSetting(db: Db, gender: "male" | "female"): Promise<number> {
  const cols = getCollections(db);
  const key = gender === "female" ? "min_age_female" : "min_age_male";
  const row = await cols.settings.findOne({ key }, { projection: { value: 1 } });
  if (!row) return gender === "female" ? 18 : 21;
  return Number(JSON.parse(row.value));
}

async function getPhotoMinCount(db: Db): Promise<number> {
  const cols = getCollections(db);
  const row = await cols.settings.findOne(
    { key: "photo_min_count" },
    { projection: { value: 1 } },
  );
  return row ? Number(JSON.parse(row.value)) : 1;
}

export async function submitStage1Case(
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
    heightCm?: number | null;
    motherTongueId?: string | null;
    diet?: string | null;
    smoke?: string | null;
    drink?: string | null;
    employer?: string | null;
    annualIncome?: string | null;
    hobbies?: string | null;
    gotra?: string | null;
    nakshatra?: string | null;
    rashi?: string | null;
    churchDiocese?: string | null;
    family?: {
      fatherName?: string;
      fatherOccupation?: string;
      motherName?: string;
      motherOccupation?: string;
      siblings?: string;
      nativePlace?: string;
    } | null;
    preferences?: {
      ageMin: number;
      ageMax: number;
      maritalStatuses?: string[];
      religionIds?: string[];
      casteIds?: string[];
      denominationIds?: string[];
      otherExpectations?: string | null;
    } | null;
    preferredCallWindow?: string | null;
    callLanguage?: string | null;
    subjectCannotConsent?: boolean;
    phone?: string;
    declarationsAccepted: {
      authorised: boolean;
      adultKnows: boolean;
      privacyNotice: boolean;
      offsitePaymentUnderstood: boolean;
    };
    now?: number;
    db?: Db;
  },
): Promise<{ profileId: string; caseId: string; refCode: string; state: CaseState }> {
  if (principal.kind !== "member") {
    throw new ForbiddenError("Member authentication required");
  }
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  const env = getEnv();

  const { authorised, adultKnows, privacyNotice, offsitePaymentUnderstood } =
    input.declarationsAccepted;
  if (!authorised || !adultKnows || !privacyNotice || !offsitePaymentUnderstood) {
    throw new ValidationError("All registration declarations must be accepted");
  }

  const ageYears = computeAgeYears(input.dobIso, now);
  const minAge = await getMinAgeSetting(db, input.gender);
  if (ageYears < minAge) {
    throw new ValidationError(
      `Registration is only open to adults meeting the minimum age requirement (${minAge}+).`,
    );
  }

  const birthYm = extractBirthYm(input.dobIso);
  const cleanName = input.subjectName.trim();
  const normalizedName = cleanName.toLowerCase().replace(/\s+/g, " ");
  const dupKeyHash = hmacKeyedHash(env.HMAC_PEPPER, `${normalizedName}|${input.dobIso}`);

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);

    // Prevent duplicate profile/case creation on double-submit or retry for the same person
    const existingSamePerson = await txCols.profiles.findOne({
      accountId: principal.accountId,
      dupKeyHash,
      deletedAt: null,
    });
    if (existingSamePerson?.currentCaseId) {
      const existingCase = await txCols.cases.findOne({ id: existingSamePerson.currentCaseId });
      if (existingCase && existingCase.state !== "Closed") {
        return {
          profileId: existingSamePerson.id,
          caseId: existingCase.id,
          refCode: existingCase.refCode,
          state: existingCase.state as CaseState,
        };
      }
    }

    if (input.phone && input.phone.trim()) {
      let phoneE164: string;
      try {
        phoneE164 = normalizePhoneIN(input.phone.trim());
      } catch {
        throw new ValidationError("Please enter a valid 10-digit Indian mobile number (+91)");
      }
      const newPhoneHash = hmacKeyedHash(env.HMAC_PEPPER, phoneE164);
      const conflict = await txCols.accounts.findOne(
        { phoneHash: newPhoneHash, id: { $ne: principal.accountId }, deletedAt: null },
        { projection: { id: 1 } },
      );
      if (conflict) {
        throw new ConflictError("This mobile number is already registered to another account.");
      }
      await txCols.accounts.updateOne(
        { id: principal.accountId },
        {
          $set: {
            phoneHash: newPhoneHash,
            phoneEnc: encryptField("accounts", "phone_enc", principal.accountId, phoneE164),
            phoneLast4: phoneLast4(phoneE164),
            updatedAt: now,
          },
        },
      );
    }
    const profileId = generateId();
    const caseId = generateId();
    const refCode = generateCaseRef();
    const dobEnc = encryptField("profiles", "dob_enc", profileId, input.dobIso);

    await txCols.profiles.insertOne({
      _id: profileId,
      id: profileId,
      accountId: principal.accountId,
      relationship: input.relationship,
      subjectName: cleanName,
      gender: input.gender,
      dobEnc,
      birthYm,
      maritalStatus: input.maritalStatus,
      religionId: input.religionId,
      casteId: input.casteId ?? null,
      subCasteId: null,
      denominationId: input.denominationId ?? null,
      communityOther: input.communityOther ?? null,
      cityId: input.cityId ?? null,
      stateId: input.stateId,
      educationLevelId: null,
      educationSummary: input.educationSummary ?? null,
      occupationId: null,
      occupationSummary: input.occupationSummary ?? null,
      motherTongueId: input.motherTongueId ?? null,
      heightCm: input.heightCm ?? null,
      diet: input.diet ?? null,
      smoking: input.smoke ?? null,
      drinking: input.drink ?? null,
      preferredCallWindow: input.preferredCallWindow ?? null,
      callLanguage: input.callLanguage ?? null,
      subjectCannotConsent: input.subjectCannotConsent ? 1 : 0,
      dupKeyHash,
      isMatchable: 0,
      showcasePublic: 0,
      activatedAt: null,
      pausedAt: null,
      currentCaseId: caseId,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    const slaFirstCallMs = 4 * 60 * 60 * 1000;
    await txCols.cases.insertOne({
      _id: caseId,
      id: caseId,
      refCode,
      profileId,
      accountId: principal.accountId,
      state: "DeskCallPending",
      closedOutcome: null,
      closedReasonCode: null,
      closedAt: null,
      assignedDeskId: null,
      assignedMatchmakerId: null,
      planId: null,
      callAttempts: 0,
      nextCallbackAt: null,
      slaDueAt: now + slaFirstCallMs,
      lawyerReviewRequired: input.subjectCannotConsent ? 1 : 0,
      checklist: null,
      stage2OpenedAt: null,
      activatedAt: null,
      membershipExpiresAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    const t1Id = generateId();
    const t2Id = generateId();
    await txCols.caseTransitions.insertMany([
      {
        _id: t1Id,
        id: t1Id,
        caseId,
        transitionId: "T01",
        fromState: null,
        toState: "Submitted",
        closedOutcome: null,
        actorType: "member",
        actorId: principal.accountId,
        reasonCode: null,
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      },
      {
        _id: t2Id,
        id: t2Id,
        caseId,
        transitionId: "T02",
        fromState: "Submitted",
        toState: "DeskCallPending",
        closedOutcome: null,
        actorType: "system",
        actorId: "intake-pipeline",
        reasonCode: null,
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      },
    ]);

    // Save unified biodata & partner preferences immediately when provided
    const encOpt = (col: string, val: string | null | undefined) =>
      val && val.trim().length > 0
        ? encryptField("profile_biodata", col, profileId, val.trim())
        : null;

    const cleanFamily: Record<string, string> = {};
    if (input.family) {
      for (const [k, v] of Object.entries(input.family)) {
        if (typeof v === "string" && v.trim().length > 0) {
          cleanFamily[k] = v.trim();
        }
      }
    }
    const hasUnifiedBiodata = Boolean(
      input.heightCm ||
        input.motherTongueId ||
        input.diet ||
        input.employer?.trim() ||
        input.annualIncome?.trim() ||
        input.hobbies?.trim() ||
        input.gotra?.trim() ||
        input.nakshatra?.trim() ||
        input.rashi?.trim() ||
        input.churchDiocese?.trim() ||
        Object.keys(cleanFamily).length > 0,
    );

    if (hasUnifiedBiodata) {
      const givenBy = input.relationship === "self" ? "subject" : "submitter";
      for (const ct of [
        "cat_religion",
        "cat_caste",
        "cat_horoscope",
        "cat_income",
        "cat_family",
        "cat_photos",
      ] as const) {
        await recordConsent(principal, {
          profileId,
          caseId,
          consentType: ct,
          status: "granted",
          givenBy,
          method: "in_app",
          noticeVersion: "2026.1",
          purposeCode: "unified_biodata",
          now,
          db: txDb,
        });
      }

      await txCols.profileBiodata.insertOne({
        _id: profileId,
        profileId,
        fullName: cleanName,
        weightKg: null,
        complexion: null,
        bodyType: null,
        disabilityNoteEnc: null,
        languagesKnown: null,
        childrenCount: null,
        hobbies: input.hobbies?.trim() || null,
        birthTimePlaceEnc: null,
        gotraEnc: encOpt("gotra_enc", input.gotra),
        nakshatraEnc: encOpt("nakshatra_enc", input.nakshatra),
        rashiEnc: encOpt("rashi_enc", input.rashi),
        doshamEnc: null,
        churchDiocese: input.churchDiocese?.trim() || null,
        highestQualificationId: null,
        institution: null,
        additionalQualifications: null,
        designation: null,
        employer: input.employer?.trim() || null,
        employmentType: null,
        workCityId: null,
        annualIncomeEnc: encOpt("annual_income_enc", input.annualIncome),
        familyEnc:
          Object.keys(cleanFamily).length > 0
            ? encryptField("profile_biodata", "family_enc", profileId, JSON.stringify(cleanFamily))
            : null,
        familyContactPhoneEnc: null,
        alternatePhoneEnc: null,
        addressEnc: null,
        pendingChangesEnc: null,
        submittedAt: now,
        reviewedAt: null,
        reviewedBy: null,
        updatedAt: now,
      });

      const visGroups = [
        "full_name",
        "photos",
        "income",
        "family",
        "horoscope",
        "employer",
        "contact",
      ] as const;
      await txCols.profileVisibility.insertMany(
        visGroups.map((grp) => ({
          _id: `${profileId}:${grp}`,
          profileId,
          fieldGroup: grp,
          level: "staff_only",
          updatedAt: now,
        })),
      );
    }

    if (input.preferences) {
      const pMin = Math.max(18, Math.min(85, input.preferences.ageMin));
      const pMax = Math.max(pMin, Math.min(85, input.preferences.ageMax));
      await txCols.partnerPreferences.insertOne({
        _id: profileId,
        profileId,
        ageMin: pMin,
        ageMax: pMax,
        heightMinCm: null,
        heightMaxCm: null,
        maritalStatuses: JSON.stringify(
          input.preferences.maritalStatuses?.length
            ? input.preferences.maritalStatuses
            : ["never_married"],
        ),
        religionIds: input.preferences.religionIds?.length
          ? JSON.stringify(input.preferences.religionIds)
          : null,
        casteIds: input.preferences.casteIds?.length
          ? JSON.stringify(input.preferences.casteIds)
          : null,
        denominationIds: input.preferences.denominationIds?.length
          ? JSON.stringify(input.preferences.denominationIds)
          : null,
        educationMinRank: null,
        occupationIds: null,
        stateIds: null,
        cityIds: null,
        diets: null,
        strictFlags: JSON.stringify({}),
        otherExpectations: input.preferences.otherExpectations?.trim() || null,
        updatedAt: now,
      });
    }

    // Sync profile_search document (replaces FTS5)
    await txCols.profileSearch.updateOne(
      { profileId },
      {
        $set: {
          _id: profileId,
          profileId,
          caseId,
          subjectName: cleanName,
          refCode,
          searchTokens: `${cleanName} ${refCode}`.toLowerCase(),
        },
      },
      { upsert: true },
    );

    const existingDup = (
      await txCols.profiles.findAll(
        { dupKeyHash, deletedAt: null },
        { projection: { id: 1 } },
      )
    ).filter((p) => p.id !== profileId);

    for (const other of existingDup) {
      const dfId = generateId();
      await txCols.duplicateFlags.insertOne({
        _id: dfId,
        id: dfId,
        profileId,
        otherProfileId: other.id,
        kind: "name_dob",
        distance: null,
        status: "open",
        reviewedBy: null,
        createdAt: now,
      });
    }

    const openCount = await txCols.cases.countDocuments({
      accountId: principal.accountId,
      state: { $ne: "Closed" },
    });
    if (openCount > 3) {
      const rfId = generateId();
      await txCols.riskFlags.insertOne({
        _id: rfId,
        id: rfId,
        accountId: principal.accountId,
        kind: "many_profiles",
        detail: `Account has ${openCount} open cases`,
        status: "open",
        createdAt: now,
        reviewedBy: null,
      });
    }

    await enqueueNotificationInTx(principal, txDb, {
      accountId: principal.accountId,
      templateKey: "request_received",
      channel: "in_app",
      vars: { ref: refCode, sla: "4 business hours" },
      now,
    });

    await writeAuditInTx(principal, txDb, {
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
  }, db);
}

export async function listDeskQueue(
  principal: StaffPrincipal,
  options: {
    cursorCreatedAt?: number;
    cursorId?: string;
    limit?: number;
    db?: Db;
  } = {},
) {
  assertStaffPermission(principal, "P01");
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const limit = Math.min(50, Math.max(1, options.limit ?? 20));

  const filter: Record<string, unknown> = {
    state: { $in: ["Submitted", "DeskCallPending"] },
    assignedDeskId: null,
  };
  if (options.cursorCreatedAt !== undefined && options.cursorId !== undefined) {
    filter.$or = [
      { createdAt: { $gt: options.cursorCreatedAt } },
      { createdAt: options.cursorCreatedAt, id: { $gt: options.cursorId } },
    ];
  }

  const caseRows = await cols.cases.findAll(filter, {
    sort: { createdAt: 1, id: 1 },
    limit,
  });

  if (caseRows.length === 0) return [];
  const profileIds = caseRows.map((c) => c.profileId);
  const profileRows = await cols.profiles.findAll(
    { id: { $in: profileIds } },
    { projection: { id: 1, subjectName: 1, stateId: 1, cityId: 1, birthYm: 1 } },
  );
  const profMap = new Map(profileRows.map((p) => [p.id, p]));

  return caseRows.map((c) => {
    const p = profMap.get(c.profileId);
    const firstName = (p?.subjectName ?? "").split(" ")[0] ?? "";
    return {
      caseId: c.id,
      refCode: c.refCode,
      state: c.state,
      callAttempts: c.callAttempts,
      slaDueAt: c.slaDueAt,
      createdAt: c.createdAt,
      subjectFirstName: firstName,
      stateId: p?.stateId ?? "",
      cityId: p?.cityId ?? null,
      birthYm: p?.birthYm ?? 0,
    };
  });
}

export async function selfAssignCase(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: Db; now?: number } = {},
): Promise<void> {
  assertStaffPermission(principal, "P02");
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const row = await txCols.cases.findOne({ id: caseId });
    if (!row) throw new NotFoundError("Case not found");

    await txCols.cases.updateOne(
      { id: caseId },
      {
        $set: {
          assignedDeskId: principal.staffId,
          assignedMatchmakerId: principal.staffId,
          updatedAt: now,
        },
      },
    );

    await writeAuditInTx(principal, txDb, {
      action: "case.self_assigned",
      entityType: "case",
      entityId: caseId,
      caseId,
      outcome: "success",
    });
  }, db);
}

export async function logCallAttempt(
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
    db?: Db;
  },
): Promise<{ callLogId: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const caseRow = await txCols.cases.findOne({ id: input.caseId });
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

    await txCols.callLogs.insertOne({
      _id: callLogId,
      id: callLogId,
      caseId: input.caseId,
      introductionId: null,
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
      durationS: null,
      nextCallbackAt: input.nextCallbackAt ?? null,
    });

    await txCols.cases.updateOne(
      { id: input.caseId },
      {
        $set: {
          callAttempts: attemptNo,
          nextCallbackAt: input.nextCallbackAt ?? caseRow.nextCallbackAt,
          updatedAt: now,
        },
      },
    );

    return { callLogId };
  }, db);
}

export async function transitionCaseState(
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
    db?: Db;
  },
): Promise<{ state: CaseState; version: number }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const caseRow = await txCols.cases.findOne({ id: input.caseId });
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

    if (principal.kind === "member") {
      if (caseRow.accountId !== principal.accountId) {
        throw new NotFoundError("Case not found");
      }
    } else if (principal.kind === "staff") {
      const permMap: Partial<
        Record<
          TransitionId,
          "P09" | "P13" | "P20" | "P21" | "P24" | "P26" | "P28" | "P29" | "P43" | "P44"
        >
      > = {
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

    const profileRow = await txCols.profiles.findOne({ id: caseRow.profileId });
    if (!profileRow) throw new NotFoundError("Profile not found");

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
      const listingConsent = await getLatestConsentStatus(
        principal,
        profileRow.id,
        "listing",
        "",
        { db: txDb },
      );
      if (listingConsent?.status !== "granted") {
        throw new ConflictError("Subject listing consent must be recorded before ConsentVerified");
      }
      const dobIso = decryptField(
        "profiles",
        "dob_enc",
        profileRow.id,
        asBuffer(profileRow.dobEnc),
      );
      const minAge = await getMinAgeSetting(txDb, profileRow.gender as "male" | "female");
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
      const verifiedPayment = await txCols.paymentLedgerEntries.findOne(
        { caseId: caseRow.id, status: "verified" },
        { projection: { id: 1 } },
      );
      if (!verifiedPayment) {
        throw new ConflictError("Verified payment ledger entry required");
      }
    }

    if (input.transitionId === "T17") {
      const biodata = await txCols.profileBiodata.findOne(
        { profileId: profileRow.id },
        { projection: { profileId: 1 } },
      );
      if (!biodata) {
        throw new ConflictError("Stage 2 biodata must be saved before submitting");
      }
      const minPhotos = await getPhotoMinCount(txDb);
      const uploadedCount = await txCols.photos.countDocuments({
        profileId: profileRow.id,
        deletedAt: null,
      });
      if (uploadedCount < minPhotos) {
        throw new ConflictError(
          `At least ${minPhotos} ${minPhotos === 1 ? "photo is" : "photos are"} required`,
        );
      }
    }

    if (input.transitionId === "T20") {
      const listingConsent = await getLatestConsentStatus(
        principal,
        profileRow.id,
        "listing",
        "",
        { db: txDb },
      );
      if (listingConsent?.status !== "granted") {
        throw new ConflictError("Subject listing consent required to activate profile");
      }
      const minPhotos = await getPhotoMinCount(txDb);
      const approvedCount = await txCols.photos.countDocuments({
        profileId: profileRow.id,
        moderationStatus: "approved",
        deletedAt: null,
      });
      if (approvedCount < minPhotos) {
        throw new ConflictError(
          `At least ${minPhotos} approved ${minPhotos === 1 ? "photo is" : "photos are"} required for Active`,
        );
      }

      const unapprovedDoc = await txCols.documents.findOne(
        {
          profileId: profileRow.id,
          deletedAt: null,
          $or: [{ avStatus: { $ne: "clean" } }, { moderationStatus: { $ne: "approved" } }],
        },
        { projection: { id: 1 } },
      );
      if (unapprovedDoc) {
        throw new ConflictError("All documents must be AV-clean and approved before Active");
      }

      const confirmedDup = await txCols.duplicateFlags.findOne(
        {
          $or: [{ profileId: profileRow.id }, { otherProfileId: profileRow.id }],
          status: "confirmed",
        },
        { projection: { id: 1 } },
      );
      if (confirmedDup) {
        throw new ConflictError("Confirmed duplicate blocks profile activation");
      }
    }

    let effectiveToState = input.toState;
    if (
      (input.transitionId === "T26" ||
        input.transitionId === "T29" ||
        input.transitionId === "T32") &&
      input.toState === "Active"
    ) {
      const remainingSent = await txCols.suggestions.findOne(
        { caseId: caseRow.id, status: "sent" },
        { projection: { id: 1 } },
      );
      if (remainingSent) {
        effectiveToState = "MatchSuggested";
      }
    }

    const nextVersion = caseRow.version + 1;
    const isMatchableNext = isMatchableState(effectiveToState) ? 1 : 0;

    const updateRes = await txCols.cases.updateOne(
      { id: caseRow.id, version: input.expectedVersion },
      {
        $set: {
          state: effectiveToState,
          closedOutcome: effectiveToState === "Closed" ? (input.closedOutcome ?? null) : null,
          closedReasonCode: effectiveToState === "Closed" ? (input.reasonCode ?? null) : null,
          closedAt: effectiveToState === "Closed" ? now : null,
          planId: input.planId ?? caseRow.planId,
          checklist: input.checklist ? JSON.stringify(input.checklist) : caseRow.checklist,
          stage2OpenedAt: input.transitionId === "T16" ? now : caseRow.stage2OpenedAt,
          activatedAt: input.transitionId === "T20" ? now : caseRow.activatedAt,
          membershipExpiresAt:
            input.transitionId === "T20"
              ? now + 180 * 24 * 60 * 60 * 1000
              : caseRow.membershipExpiresAt,
          version: nextVersion,
          updatedAt: now,
        },
      },
    );

    if (updateRes.matchedCount === 0) {
      throw new ConflictError("Concurrent case update detected");
    }

    await txCols.profiles.updateOne(
      { id: profileRow.id },
      {
        $set: {
          isMatchable: isMatchableNext,
          activatedAt: input.transitionId === "T20" ? now : profileRow.activatedAt,
          updatedAt: now,
        },
      },
    );

    if (effectiveToState === "Closed") {
      await txCols.suggestions.updateMany(
        {
          $or: [{ caseId: caseRow.id }, { candidateCaseId: caseRow.id }],
          status: { $in: ["proposed", "sent"] },
        },
        { $set: { status: "withdrawn", respondedAt: now } },
      );

      await txCols.introductions.updateMany(
        {
          $or: [{ aCaseId: caseRow.id }, { bCaseId: caseRow.id }],
          state: { $ne: "closed" },
        },
        {
          $set: {
            state: "closed",
            closeReason: input.reasonCode ?? input.closedOutcome ?? "case_closed",
            closedAt: now,
            updatedAt: now,
          },
        },
      );

      if (input.closedOutcome === "Rejected") {
        const hasPaid = await txCols.paymentLedgerEntries.findOne(
          { caseId: caseRow.id, status: "verified" },
          { projection: { id: 1 } },
        );
        if (hasPaid) {
          const alertId = generateId();
          await txCols.staffAlerts.insertOne({
            _id: alertId,
            id: alertId,
            kind: "refund_due",
            targetRole: "accounts",
            caseId: caseRow.id,
            staffUserId: null,
            createdAt: now,
            acknowledgedBy: null,
            acknowledgedAt: null,
          });
        }
      }
    }

    const transId = generateId();
    const notesEnc = input.notes
      ? encryptField("case_transitions", "notes_enc", transId, input.notes)
      : null;

    await txCols.caseTransitions.insertOne({
      _id: transId,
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
    });

    if (input.transitionId === "T16") {
      await enqueueNotificationInTx(principal, txDb, {
        accountId: caseRow.accountId,
        templateKey: "stage2_open",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    } else if (input.transitionId === "T19") {
      await enqueueNotificationInTx(principal, txDb, {
        accountId: caseRow.accountId,
        templateKey: "changes_requested",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    } else if (input.transitionId === "T20") {
      await enqueueNotificationInTx(principal, txDb, {
        accountId: caseRow.accountId,
        templateKey: "profile_active",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    } else if (effectiveToState === "Closed") {
      await enqueueNotificationInTx(principal, txDb, {
        accountId: caseRow.accountId,
        templateKey: "case_closed",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    }

    await writeAuditInTx(principal, txDb, {
      action: `case.transition.${input.transitionId}`,
      entityType: "case",
      entityId: caseRow.id,
      caseId: caseRow.id,
      outcome: "success",
      metadata: { fromState, toState: effectiveToState },
    });

    return { state: effectiveToState, version: nextVersion };
  }, db);
}

export async function getCaseForOwner(
  principal: Principal,
  caseId: string,
  options: { db?: Db } = {},
): Promise<{
  id: string;
  refCode: string;
  state: string;
  closedOutcome: string | null;
  profileId: string;
  subjectName: string;
  relationship: string;
}> {
  if (principal.kind !== "member") {
    throw new NotFoundError("Case not found");
  }
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const caseRow = await cols.cases.findOne({ id: caseId, accountId: principal.accountId });
  if (!caseRow) {
    throw new NotFoundError("Case not found");
  }
  const profileRow = await cols.profiles.findOne(
    { id: caseRow.profileId },
    { projection: { subjectName: 1, relationship: 1 } },
  );
  if (!profileRow) {
    throw new NotFoundError("Case not found");
  }
  return {
    id: caseRow.id,
    refCode: caseRow.refCode,
    state: caseRow.state,
    closedOutcome: caseRow.closedOutcome,
    profileId: caseRow.profileId,
    subjectName: profileRow.subjectName,
    relationship: profileRow.relationship,
  };
}

export async function getStaffCaseSummary(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const caseRow = await cols.cases.findOne({ id: caseId });
  if (!caseRow) {
    throw new NotFoundError("Case not found");
  }
  const profileRow = await cols.profiles.findOne(
    { id: caseRow.profileId },
    { projection: { subjectName: 1 } },
  );
  if (!profileRow) {
    throw new NotFoundError("Case not found");
  }

  try {
    assertStaffPermission(principal, "P04", {
      assignedDeskId: caseRow.assignedDeskId,
      assignedMatchmakerId: caseRow.assignedMatchmakerId,
    });
  } catch (err) {
    await writeAuditInTx(principal, db, {
      action: "authz.denied",
      entityType: "case",
      entityId: caseId,
      caseId,
      outcome: "denied",
      metadata: { permission: "P04" },
    });
    throw err;
  }

  return {
    id: caseRow.id,
    refCode: caseRow.refCode,
    state: caseRow.state,
    assignedDeskId: caseRow.assignedDeskId,
    assignedMatchmakerId: caseRow.assignedMatchmakerId,
    subjectName: profileRow.subjectName,
  };
}

export async function getStaffCaseFullProfile(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: Db; now?: number } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  const caseRow = await cols.cases.findOne({ id: caseId });
  if (!caseRow) throw new NotFoundError("Case not found");
  const profileRow = await cols.profiles.findOne({ id: caseRow.profileId });
  if (!profileRow) throw new NotFoundError("Case not found");
  const [biodataRow, photoDocs] = await Promise.all([
    cols.profileBiodata.findOne({ profileId: profileRow.id }),
    cols.photos.findAll(
      { profileId: profileRow.id, deletedAt: null },
      { sort: { isPrimary: -1, sortOrder: 1 } },
    ),
  ]);

  assertStaffPermission(principal, "P06", {
    assignedDeskId: caseRow.assignedDeskId,
    assignedMatchmakerId: caseRow.assignedMatchmakerId,
  });

  await writeAuditInTx(principal, db, {
    action: "profile.full_view",
    entityType: "profile",
    entityId: profileRow.id,
    caseId,
    outcome: "success",
  });

  const decryptOpt = (col: string, buf: Buffer | null | undefined) =>
    buf ? decryptField("profile_biodata", col, profileRow.id, asBuffer(buf)) : null;

  let family: Record<string, string> | null = null;
  const familyStr = decryptOpt("family_enc", biodataRow?.familyEnc);
  if (familyStr) {
    try {
      family = JSON.parse(familyStr) as Record<string, string>;
    } catch {
      family = null;
    }
  }
  const bioExt = biodataRow as
    | (typeof biodataRow & {
        currentCity?: string | null;
        workCity?: string | null;
        yearOfPassing?: number | null;
      })
    | null;

  return {
    caseId: caseRow.id,
    refCode: caseRow.refCode,
    state: caseRow.state,
    profileId: profileRow.id,
    subjectName: profileRow.subjectName,
    gender: profileRow.gender,
    relationship: profileRow.relationship,
    maritalStatus: profileRow.maritalStatus,
    heightCm: profileRow.heightCm,
    diet: profileRow.diet,
    educationSummary: profileRow.educationSummary,
    occupationSummary: profileRow.occupationSummary,
    dobIso: decryptField("profiles", "dob_enc", profileRow.id, asBuffer(profileRow.dobEnc)),
    biodata: biodataRow
      ? {
          fullName: biodataRow.fullName,
          designation: biodataRow.designation,
          employer: biodataRow.employer,
          institution: biodataRow.institution,
          annualIncome: decryptOpt("annual_income_enc", biodataRow.annualIncomeEnc),
          currentCity: bioExt?.currentCity ?? null,
          workCity: bioExt?.workCity ?? null,
          yearOfPassing: bioExt?.yearOfPassing ?? null,
          gotra: decryptOpt("gotra_enc", biodataRow.gotraEnc),
          nakshatra: decryptOpt("nakshatra_enc", biodataRow.nakshatraEnc),
          rashi: decryptOpt("rashi_enc", biodataRow.rashiEnc),
          churchDiocese: biodataRow.churchDiocese,
          familyContactName: family?.contactPerson ?? null,
          familyContactPhone: decryptOpt(
            "family_contact_phone_enc",
            biodataRow.familyContactPhoneEnc,
          ),
          family,
        }
      : null,
    photos: photoDocs.map((ph) => ({
      id: ph.id,
      isPrimary: Boolean(ph.isPrimary),
      moderationStatus: ph.moderationStatus,
      previewUrl: `${signFileAccessUrl(ph.id, principal.sessionId, "thumb", 300, now).url}&actor=admin`,
    })),
    watermark: `${principal.displayName} · ${new Date(now).toISOString()}`,
  };
}

export async function revealCasePhone(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: Db } = {},
): Promise<{ phoneE164: string }> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);

  const caseRow = await cols.cases.findOne({ id: caseId });
  if (!caseRow) throw new NotFoundError("Case not found");
  const accountRow = await cols.accounts.findOne(
    { id: caseRow.accountId },
    { projection: { id: 1, phoneEnc: 1 } },
  );
  if (!accountRow) throw new NotFoundError("Case not found");

  assertStaffPermission(principal, "P07", {
    assignedDeskId: caseRow.assignedDeskId,
    assignedMatchmakerId: caseRow.assignedMatchmakerId,
  });

  const phoneE164 = decryptField(
    "accounts",
    "phone_enc",
    accountRow.id,
    asBuffer(accountRow.phoneEnc),
  );
  await writeAuditInTx(principal, db, {
    action: "profile.phone_reveal",
    entityType: "account",
    entityId: accountRow.id,
    caseId,
    outcome: "success",
  });

  return { phoneE164 };
}
