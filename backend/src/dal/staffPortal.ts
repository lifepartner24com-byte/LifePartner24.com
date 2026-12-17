import type { Db } from "mongodb";
import { asBuffer, getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import { sharedCache } from "@/services/cache";
import { decryptField, encryptField, generateId } from "@/services/crypto";
import { signFileAccessUrl } from "@/services/uploadPipeline";
import { writeAuditInTx } from "./audit";
import { findAndRankMatches } from "./matching";
import { enqueueNotificationInTx } from "./notifications";
import { assertStaffPermission, resolveStaffScope } from "./permissions";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type StaffPrincipal,
} from "./types";

export type StaffQueueTab =
  | "registered"
  | "new"
  | "callbacks"
  | "stage2_review"
  | "active"
  | "my_cases";

function decryptAdminPhone(
  accountId: string,
  phoneEnc: Buffer | null | undefined,
  last4: string,
): string {
  if (last4 === "----" || !phoneEnc) return "Not set";
  const dec = decryptField("accounts", "phone_enc", accountId, asBuffer(phoneEnc));
  return dec.startsWith("pending-google-") ? "Not set" : dec;
}

export async function getStaffQueueOverview(
  principal: StaffPrincipal,
  input: { tab?: StaffQueueTab; limit?: number; now?: number; db?: Db } = {},
) {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  const limit = Math.min(Math.max(input.limit ?? 30, 1), 100);
  const tab = input.tab ?? "new";

  if (tab === "registered") {
    assertStaffPermission(principal, "P01");
    const [accounts, existingProfiles] = await Promise.all([
      cols.accounts.findAll(
        { deletedAt: null },
        { sort: { createdAt: -1 }, limit: 200 },
      ),
      cols.profiles.findAll({ deletedAt: null }, { projection: { accountId: 1 } }),
    ]);
    const accountsWithProfile = new Set(existingProfiles.map((p) => p.accountId));
    const registeredOnly = accounts
      .filter((a) => !accountsWithProfile.has(a.id))
      .slice(0, limit);

    return {
      tab,
      openAlertsCount: 0,
      items: registeredOnly.map((a) => ({
        caseId: "",
        refCode: a.id.slice(0, 8),
        state: "Registered",
        callAttempts: 0,
        nextCallbackAt: null,
        slaDueAt: a.createdAt,
        createdAt: a.createdAt,
        assignedDeskId: null,
        assignedMatchmakerId: null,
        profileId: "",
        subjectName: a.fullName,
        relationship: a.emailEnc
          ? decryptField("accounts", "email_enc", a.id, asBuffer(a.emailEnc))
          : "Account",
        gender: a.status,
        phoneLast4: a.phoneLast4,
        phoneE164: decryptAdminPhone(a.id, a.phoneEnc, a.phoneLast4),
        lastCallOutcome: null,
        hasListingConsent: false,
        isOverdueCallback: false,
        isSlaBreached: false,
      })),
    };
  }

  if (tab === "new") {
    assertStaffPermission(principal, "P01");
  } else if (tab === "callbacks") {
    assertStaffPermission(principal, "P02");
  } else if (tab === "stage2_review") {
    assertStaffPermission(principal, "P24");
  } else {
    assertStaffPermission(principal, "P04");
  }

  const p04Scope = resolveStaffScope(principal, "P04");
  const isAllScope = p04Scope === "all";

  let caseFilter: Record<string, unknown>;
  let sort: Record<string, 1 | -1>;

  if (tab === "new") {
    caseFilter = {
      state: { $in: ["Submitted", "DeskCallPending", "Called", "ConsentVerified", "Stage2Open"] },
    };
    sort = { createdAt: -1, id: 1 };
  } else if (tab === "callbacks") {
    caseFilter = {
      state: { $in: ["DeskCallPending", "Called"] },
      nextCallbackAt: { $ne: null },
      ...(isAllScope ? {} : { assignedDeskId: principal.staffId }),
    };
    sort = { nextCallbackAt: 1, id: 1 };
  } else if (tab === "stage2_review") {
    caseFilter = {
      state: { $in: ["Stage2Received", "UnderReview"] },
      ...(isAllScope ? {} : { assignedMatchmakerId: principal.staffId }),
    };
    sort = { updatedAt: 1, id: 1 };
  } else if (tab === "active") {
    caseFilter = {
      state: {
        $in: [
          "Active",
          "MatchSuggested",
          "MemberInterested",
          "CounterpartyFlagged",
          "BothConsented",
          "MeetingScheduled",
        ],
      },
    };
    sort = { updatedAt: -1, id: 1 };
  } else {
    caseFilter = {
      state: { $ne: "Closed" },
      ...(isAllScope
        ? {}
        : {
            $or: [
              { assignedDeskId: principal.staffId },
              { assignedMatchmakerId: principal.staffId },
            ],
          }),
    };
    sort = { updatedAt: -1, id: 1 };
  }

  const [caseRows, openAlertsCount] = await Promise.all([
    cols.cases.findAll(caseFilter, { sort, limit }),
    cols.staffAlerts.countDocuments({ acknowledgedAt: null }),
  ]);

  if (caseRows.length === 0) {
    return { tab, openAlertsCount, items: [] };
  }

  const profileIds = [...new Set(caseRows.map((c) => c.profileId))];
  const accountIds = [...new Set(caseRows.map((c) => c.accountId))];
  const caseIds = caseRows.map((c) => c.id);

  const [profileDocs, accountDocs, callDocs, consentDocs] = await Promise.all([
    cols.profiles.findAll({ id: { $in: profileIds } }),
    cols.accounts.findAll(
      { id: { $in: accountIds } },
      { projection: { id: 1, phoneLast4: 1, phoneEnc: 1 } },
    ),
    cols.callLogs.findAll(
      { caseId: { $in: caseIds } },
      { sort: { startedAt: -1 }, projection: { caseId: 1, outcome: 1 } },
    ),
    cols.consentRecords.findAll(
      { profileId: { $in: profileIds }, consentType: "listing", scopeRef: "" },
      { sort: { createdAt: -1 }, projection: { profileId: 1, status: 1 } },
    ),
  ]);

  const profMap = new Map(profileDocs.map((p) => [p.id, p]));
  const acctMap = new Map(accountDocs.map((a) => [a.id, a]));
  const lastCallMap = new Map<string, string>();
  for (const cl of callDocs) {
    if (!lastCallMap.has(cl.caseId)) lastCallMap.set(cl.caseId, cl.outcome);
  }
  const listingConsentMap = new Map<string, boolean>();
  for (const cr of consentDocs) {
    if (!listingConsentMap.has(cr.profileId)) {
      listingConsentMap.set(cr.profileId, cr.status === "granted");
    }
  }

  return {
    tab,
    openAlertsCount,
    items: caseRows
      .map((c) => {
        const p = profMap.get(c.profileId);
        const a = acctMap.get(c.accountId);
        if (!p || !a) return null;
        return {
          caseId: c.id,
          refCode: c.refCode,
          state: c.state,
          callAttempts: c.callAttempts,
          nextCallbackAt: c.nextCallbackAt,
          slaDueAt: c.slaDueAt,
          createdAt: c.createdAt,
          assignedDeskId: c.assignedDeskId,
          assignedMatchmakerId: c.assignedMatchmakerId,
          profileId: p.id,
          subjectName: p.subjectName,
          relationship: p.relationship,
          gender: p.gender,
          phoneLast4: a.phoneLast4,
          phoneE164: decryptAdminPhone(a.id, a.phoneEnc, a.phoneLast4),
          lastCallOutcome: lastCallMap.get(c.id) ?? null,
          hasListingConsent: listingConsentMap.get(p.id) ?? false,
          isOverdueCallback: c.nextCallbackAt !== null && c.nextCallbackAt <= now,
          isSlaBreached: c.slaDueAt !== null && c.slaDueAt <= now,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
  };
}

export async function getStaffCaseWorkspace(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: Db; now?: number } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  const caseRow = await cols.cases.findOne({ id: caseId });
  if (!caseRow) throw new NotFoundError("Case not found");

  const [profile, account] = await Promise.all([
    cols.profiles.findOne({ id: caseRow.profileId }),
    cols.accounts.findOne(
      { id: caseRow.accountId },
      { projection: { id: 1, phoneLast4: 1, phoneEnc: 1 } },
    ),
  ]);
  if (!profile || !account) throw new NotFoundError("Case not found");

  assertStaffPermission(principal, "P04", {
    assignedDeskId: caseRow.assignedDeskId,
    assignedMatchmakerId: caseRow.assignedMatchmakerId,
  });

  const [transitions, calls, consents, ledgerRows, activePlans] = await Promise.all([
    cols.caseTransitions.findAll({ caseId }, { sort: { createdAt: -1 }, limit: 30 }),
    cols.callLogs.findAll(
      { caseId },
      {
        sort: { startedAt: -1 },
        limit: 20,
        projection: {
          _id: 0,
          id: 1,
          staffUserId: 1,
          calledDifferentNumber: 1,
          outcome: 1,
          notesEnc: 1,
          startedAt: 1,
          durationS: 1,
        },
      },
    ),
    cols.consentRecords.findAll(
      { profileId: profile.id },
      {
        sort: { createdAt: -1 },
        limit: 40,
        projection: {
          _id: 0,
          id: 1,
          consentType: 1,
          scopeRef: 1,
          status: 1,
          givenBy: 1,
          method: 1,
          calledDifferentNumber: 1,
          noticeVersion: 1,
          createdAt: 1,
        },
      },
    ),
    cols.paymentLedgerEntries.findAll(
      { caseId },
      {
        sort: { recordedAt: -1 },
        projection: {
          _id: 0,
          id: 1,
          planId: 1,
          amountPaise: 1,
          mode: 1,
          transactionRef: 1,
          receivedOn: 1,
          status: 1,
          receiptNo: 1,
          recordedBy: 1,
          verifiedBy: 1,
        },
      },
    ),
    cols.plans.findAll(
      { active: 1 },
      {
        sort: { sortOrder: 1 },
        projection: { _id: 0, id: 1, key: 1, name: 1, pricePaise: 1, validityDays: 1 },
      },
    ),
  ]);

  const canViewFullProfile = resolveStaffScope(principal, "P06") === "all";
  const canRevealPhone = resolveStaffScope(principal, "P07") === "all";

  return {
    caseInfo: caseRow,
    profileSummary: {
      id: profile.id,
      subjectName: profile.subjectName,
      relationship: profile.relationship,
      gender: profile.gender,
      maritalStatus: profile.maritalStatus,
      educationSummary: profile.educationSummary,
      occupationSummary: profile.occupationSummary,
      phoneLast4: account.phoneLast4,
      phoneE164: decryptAdminPhone(account.id, account.phoneEnc, account.phoneLast4),
    },
    capabilities: {
      canViewFullProfile,
      canRevealPhone,
    },
    transitions,
    calls: calls.map((c) => ({
      id: c.id,
      staffUserId: c.staffUserId,
      calledDifferentNumber: Boolean(c.calledDifferentNumber),
      outcome: c.outcome,
      notes: c.notesEnc
        ? decryptField("call_logs", "notes_enc", c.id, asBuffer(c.notesEnc))
        : null,
      startedAt: c.startedAt,
      durationS: c.durationS,
    })),
    consents,
    ledgerEntries: ledgerRows,
    activePlans,
    watermark: `${principal.displayName} · ${new Date(now).toISOString()}`,
  };
}

export async function listModerationAndFlagsQueue(
  principal: StaffPrincipal,
  options: { db?: Db; now?: number } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P23");

  const [photoDocs, docDocs, openDuplicates, openRisks] = await Promise.all([
    cols.photos.findAll(
      { moderationStatus: "pending", deletedAt: null },
      { sort: { createdAt: 1 }, limit: 50 },
    ),
    cols.documents.findAll(
      { moderationStatus: "pending", deletedAt: null },
      { sort: { createdAt: 1 }, limit: 50 },
    ),
    cols.duplicateFlags.findAll(
      { status: "open" },
      { sort: { createdAt: -1 }, limit: 40 },
    ),
    cols.riskFlags.findAll(
      { status: "open" },
      { sort: { createdAt: -1 }, limit: 40 },
    ),
  ]);

  const profIds = [
    ...new Set([...photoDocs.map((p) => p.profileId), ...docDocs.map((d) => d.profileId)]),
  ];
  const profDocs =
    profIds.length > 0
      ? await cols.profiles.findAll(
          { id: { $in: profIds } },
          { projection: { id: 1, subjectName: 1, currentCaseId: 1 } },
        )
      : [];
  const profMap = new Map(profDocs.map((p) => [p.id, p]));

  return {
    pendingPhotos: photoDocs.map((p) => {
      const prof = profMap.get(p.profileId);
      return {
        id: p.id,
        profileId: p.profileId,
        subjectName: prof?.subjectName ?? "Unknown",
        caseId: prof?.currentCaseId ?? null,
        mime: p.mime,
        width: p.width,
        height: p.height,
        createdAt: p.createdAt,
        previewUrl: `${signFileAccessUrl(p.id, principal.sessionId, "thumb", 300, now).url}&actor=admin`,
      };
    }),
    pendingDocuments: docDocs.map((d) => {
      const prof = profMap.get(d.profileId);
      return {
        id: d.id,
        profileId: d.profileId,
        subjectName: prof?.subjectName ?? "Unknown",
        caseId: prof?.currentCaseId ?? null,
        kind: d.kind,
        pageCount: d.pageCount,
        avStatus: d.avStatus,
        createdAt: d.createdAt,
        page1Url: `${signFileAccessUrl(d.id, principal.sessionId, "page_1", 300, now).url}&actor=admin`,
      };
    }),
    openDuplicates,
    openRisks,
  };
}

export async function resolveFlagStatus(
  principal: StaffPrincipal,
  input: {
    kind: "duplicate" | "risk";
    flagId: string;
    status: "dismissed" | "confirmed" | "resolved";
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  assertStaffPermission(principal, "P23");

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    if (input.kind === "duplicate") {
      if (input.status === "resolved") {
        throw new ValidationError("Duplicate flag supports dismissed or confirmed");
      }
      await txCols.duplicateFlags.updateOne(
        { id: input.flagId },
        { $set: { status: input.status, reviewedBy: principal.staffId } },
      );
    } else {
      await txCols.riskFlags.updateOne(
        { id: input.flagId },
        { $set: { status: input.status, reviewedBy: principal.staffId } },
      );
    }
    await writeAuditInTx(principal, txDb, {
      action: `flag.${input.kind}.${input.status}`,
      entityType: `${input.kind}_flag`,
      entityId: input.flagId,
      outcome: "success",
    });
  }, db);
}

export async function listStaffLedgerEntries(
  principal: StaffPrincipal,
  options: { status?: string; db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  assertStaffPermission(principal, "P16");

  const entryFilter = options.status ? { status: options.status } : {};
  const [rawEntries, refundRows, selectableCases, activePlans] = await Promise.all([
    cols.paymentLedgerEntries.findAll(entryFilter, {
      sort: { recordedAt: -1 },
      limit: 100,
    }),
    cols.refunds.findAll({}, { sort: { recordedAt: -1 }, limit: 100 }),
    cols.cases.findAll(
      { state: { $ne: "Closed" } },
      {
        limit: 100,
        sort: { updatedAt: -1 },
        projection: { _id: 0, id: 1, refCode: 1, state: 1, planId: 1, profileId: 1 },
      },
    ),
    cols.plans.findAll(
      { active: 1 },
      { projection: { _id: 0, id: 1, key: 1, name: 1, pricePaise: 1 } },
    ),
  ]);

  const caseIds = [...new Set([...rawEntries.map((e) => e.caseId), ...selectableCases.map((c) => c.id)])];
  const planIds = [...new Set(rawEntries.map((e) => e.planId))];
  const [caseDocs, planDocs] = await Promise.all([
    caseIds.length > 0
      ? cols.cases.findAll(
          { id: { $in: caseIds } },
          { projection: { id: 1, refCode: 1, profileId: 1, accountId: 1 } },
        )
      : Promise.resolve([]),
    planIds.length > 0
      ? cols.plans.findAll({ id: { $in: planIds } }, { projection: { id: 1, name: 1 } })
      : Promise.resolve([]),
  ]);
  const profileIds = [...new Set(caseDocs.map((c) => c.profileId))];
  const accountIds = [...new Set(caseDocs.map((c) => c.accountId))];
  const [profileDocs, accountDocs] = await Promise.all([
    profileIds.length > 0
      ? cols.profiles.findAll({ id: { $in: profileIds } }, { projection: { id: 1, subjectName: 1 } })
      : Promise.resolve([]),
    accountIds.length > 0
      ? cols.accounts.findAll({ id: { $in: accountIds } }, { projection: { id: 1, fullName: 1 } })
      : Promise.resolve([]),
  ]);
  const profileNameMap = new Map(profileDocs.map((p) => [p.id, p.subjectName]));
  const accountNameMap = new Map(accountDocs.map((a) => [a.id, a.fullName]));
  const caseRefMap = new Map(caseDocs.map((c) => [c.id, c.refCode]));
  const caseNameMap = new Map(
    caseDocs.map((c) => [
      c.id,
      profileNameMap.get(c.profileId) || accountNameMap.get(c.accountId) || null,
    ]),
  );
  const planNameMap = new Map(planDocs.map((p) => [p.id, p.name]));

  const entries = rawEntries.map((e) => ({
    id: e.id,
    caseId: e.caseId,
    refCode: caseRefMap.get(e.caseId) ?? "",
    subjectName: caseNameMap.get(e.caseId) ?? null,
    planId: e.planId,
    planName: planNameMap.get(e.planId) ?? "Registration Fee",
    amountPaise: e.amountPaise,
    mode: e.mode,
    transactionRef: e.transactionRef,
    receivedOn: e.receivedOn,
    status: e.status,
    recordedBy: e.recordedBy,
    recordedAt: e.recordedAt,
    verifiedBy: e.verifiedBy,
    verifiedAt: e.verifiedAt,
    receiptNo: e.receiptNo,
    notes: e.notes,
    voidReason: e.voidReason,
    voidedBy: e.voidedBy,
    voidVerifiedBy: e.voidVerifiedBy,
  }));

  return {
    entries,
    refunds: refundRows,
    selectableCases: selectableCases.map((c) => ({
      id: c.id,
      refCode: c.refCode,
      state: c.state,
      planId: c.planId,
      subjectName: profileNameMap.get(c.profileId) ?? null,
    })),
    activePlans,
    currentStaffId: principal.staffId,
    todayIstDate: new Date(Date.now() + 5.5 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10),
  };
}

export async function listStaffIntroductionsQueue(
  principal: StaffPrincipal,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  assertStaffPermission(principal, "P27");

  const scope = resolveStaffScope(principal, "P27");
  const isAll = scope === "all";

  const rows = await cols.introductions.findAll(
    { state: { $in: ["flagged", "b_contacted", "consented", "shared", "meeting"] } },
    {
      sort: { updatedAt: -1 },
      limit: 80,
      projection: {
        _id: 0,
        id: 1,
        suggestionId: 1,
        aProfileId: 1,
        bProfileId: 1,
        aCaseId: 1,
        bCaseId: 1,
        state: 1,
        aConsentId: 1,
        bConsentId: 1,
        detailsSharedAt: 1,
        closeReason: 1,
        updatedAt: 1,
      },
    },
  );

  let filtered = rows;
  if (!isAll) {
    const visibleCases = await cols.cases.findAll(
      {
        $or: [
          { assignedDeskId: principal.staffId },
          { assignedMatchmakerId: principal.staffId },
        ],
      },
      { projection: { id: 1 } },
    );
    const visibleIds = new Set(visibleCases.map((c) => c.id));
    filtered = rows.filter((r) => visibleIds.has(r.aCaseId) || visibleIds.has(r.bCaseId));
  }

  const pIds = Array.from(new Set(filtered.flatMap((r) => [r.aProfileId, r.bProfileId])));
  const cIds = Array.from(new Set(filtered.flatMap((r) => [r.aCaseId, r.bCaseId])));
  const [pDocs, cDocs] = await Promise.all([
    pIds.length > 0
      ? cols.profiles.findAll({ id: { $in: pIds } }, { projection: { id: 1, subjectName: 1 } })
      : Promise.resolve([]),
    cIds.length > 0
      ? cols.cases.findAll({ id: { $in: cIds } }, { projection: { id: 1, refCode: 1 } })
      : Promise.resolve([]),
  ]);
  const pMap = new Map(pDocs.map((p) => [p.id, p.subjectName]));
  const cMap = new Map(cDocs.map((c) => [c.id, c.refCode]));

  return filtered.map((r) => ({
    ...r,
    aName: pMap.get(r.aProfileId) ?? "Member A",
    aRefCode: cMap.get(r.aCaseId) ?? r.aCaseId.slice(0, 8),
    bName: pMap.get(r.bProfileId) ?? "Member B",
    bRefCode: cMap.get(r.bCaseId) ?? r.bCaseId.slice(0, 8),
  }));
}

export async function listStaffMeetingsQueue(
  principal: StaffPrincipal,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  assertStaffPermission(principal, "P29");

  const rows = await cols.meetings.findAll({}, { sort: { scheduledAt: 1 }, limit: 100 });
  const introIds = [...new Set(rows.map((m) => m.introductionId))];
  const intros =
    introIds.length > 0 ? await cols.introductions.findAll({ id: { $in: introIds } }) : [];
  const introMap = new Map(intros.map((i) => [i.id, i]));

  const profileIds = [...new Set(intros.flatMap((i) => [i.aProfileId, i.bProfileId]))];
  const caseIds = [...new Set(intros.flatMap((i) => [i.aCaseId, i.bCaseId]))];
  const [profiles, cases] = await Promise.all([
    profileIds.length > 0
      ? cols.profiles.findAll({ id: { $in: profileIds } }, { projection: { id: 1, subjectName: 1 } })
      : Promise.resolve([]),
    caseIds.length > 0
      ? cols.cases.findAll({ id: { $in: caseIds } }, { projection: { id: 1, refCode: 1 } })
      : Promise.resolve([]),
  ]);
  const pMap = new Map(profiles.map((p) => [p.id, p.subjectName]));
  const cMap = new Map(cases.map((c) => [c.id, c.refCode]));

  return rows.map((m) => {
    const intro = introMap.get(m.introductionId);
    return {
      id: m.id,
      introductionId: m.introductionId,
      memberAName: intro ? (pMap.get(intro.aProfileId) ?? "Member A") : null,
      memberARef: intro ? (cMap.get(intro.aCaseId) ?? intro.aCaseId.slice(0, 8)) : null,
      memberBName: intro ? (pMap.get(intro.bProfileId) ?? "Member B") : null,
      memberBRef: intro ? (cMap.get(intro.bCaseId) ?? intro.bCaseId.slice(0, 8)) : null,
      scheduledAt: m.scheduledAt,
      mode: m.mode,
      locationNote: m.locationNoteEnc
        ? decryptField("meetings", "location_note_enc", m.id, asBuffer(m.locationNoteEnc))
        : null,
      status: m.status,
      aOutcome: m.aOutcome,
      bOutcome: m.bOutcome,
      outcomeNotes: m.outcomeNotesEnc
        ? decryptField("meetings", "outcome_notes_enc", m.id, asBuffer(m.outcomeNotesEnc))
        : null,
      followUpAt: m.followUpAt,
    };
  });
}

export async function listStaffEnquiries(
  principal: StaffPrincipal,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  assertStaffPermission(principal, "P32");

  const rows = await cols.eventEnquiries.findAll({}, { sort: { createdAt: -1 }, limit: 100 });

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: decryptField("event_enquiries", "phone_enc", r.id, asBuffer(r.phoneEnc)),
    email: r.emailEnc
      ? decryptField("event_enquiries", "email_enc", r.id, asBuffer(r.emailEnc))
      : null,
    eventType: r.eventType,
    eventDate: r.eventDate,
    city: r.city,
    message: decryptField("event_enquiries", "message_enc", r.id, asBuffer(r.messageEnc)),
    status: r.status,
    notes: r.notesEnc
      ? decryptField("event_enquiries", "notes_enc", r.id, asBuffer(r.notesEnc))
      : null,
    createdAt: r.createdAt,
  }));
}

export async function updateStaffEnquiry(
  principal: StaffPrincipal,
  enquiryId: string,
  input: {
    status: "new" | "contacted" | "quoted" | "won" | "lost" | "closed";
    notes?: string | null;
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P32");

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const setFields: Record<string, unknown> = {
      status: input.status,
      assignedTo: principal.staffId,
      updatedAt: now,
    };
    if (input.notes?.trim()) {
      setFields.notesEnc = encryptField(
        "event_enquiries",
        "notes_enc",
        enquiryId,
        input.notes.trim(),
      );
    }
    await txCols.eventEnquiries.updateOne({ id: enquiryId }, { $set: setFields });

    await writeAuditInTx(principal, txDb, {
      action: "event_enquiry.update",
      entityType: "event_enquiry",
      entityId: enquiryId,
      outcome: "success",
      metadata: { status: input.status },
    });
  }, db);
}

export async function listStaffContactMessages(
  principal: StaffPrincipal,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  assertStaffPermission(principal, "P33");

  const rows = await cols.contactMessages.findAll({}, { sort: { createdAt: -1 }, limit: 100 });

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: decryptField("contact_messages", "phone_enc", r.id, asBuffer(r.phoneEnc)),
    email: r.emailEnc
      ? decryptField("contact_messages", "email_enc", r.id, asBuffer(r.emailEnc))
      : null,
    topic: r.topic,
    message: decryptField("contact_messages", "message_enc", r.id, asBuffer(r.messageEnc)),
    status: r.status,
    notes: r.notesEnc
      ? decryptField("contact_messages", "notes_enc", r.id, asBuffer(r.notesEnc))
      : null,
    createdAt: r.createdAt,
  }));
}

export async function updateStaffContactMessage(
  principal: StaffPrincipal,
  messageId: string,
  input: {
    status: "new" | "contacted" | "quoted" | "won" | "lost" | "closed";
    notes?: string | null;
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P33");

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const setFields: Record<string, unknown> = {
      status: input.status,
      assignedTo: principal.staffId,
      updatedAt: now,
    };
    if (input.notes?.trim()) {
      setFields.notesEnc = encryptField(
        "contact_messages",
        "notes_enc",
        messageId,
        input.notes.trim(),
      );
    }
    await txCols.contactMessages.updateOne({ id: messageId }, { $set: setFields });

    await writeAuditInTx(principal, txDb, {
      action: "contact.update",
      entityType: "contact_message",
      entityId: messageId,
      outcome: "success",
      metadata: { status: input.status },
    });
  }, db);
}

export async function getAdminOverview(
  principal: StaffPrincipal,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  assertStaffPermission(principal, "P03");

  const [
    staffRows,
    staffRoleDocs,
    roleDocs,
    pagesList,
    faqsList,
    storiesList,
    plansList,
    lookupsList,
    templatesList,
    settingsList,
    privacyList,
    retentionList,
  ] = await Promise.all([
    cols.staffUsers.findAll(
      {},
      {
        sort: { username: 1 },
        projection: {
          _id: 0,
          id: 1,
          username: 1,
          displayName: 1,
          status: 1,
          workLocation: 1,
          lastLoginAt: 1,
        },
      },
    ),
    cols.staffUserRoles.findAll(),
    cols.roles.findAll(),
    cols.contentPages.findAll(),
    cols.faqItems.findAll({}, { sort: { sortOrder: 1 } }),
    cols.successStories.findAll(),
    cols.plans.findAll({}, { sort: { sortOrder: 1 } }),
    cols.lookupItems.findAll({}, { sort: { listKey: 1, rank: 1 } }),
    cols.notificationTemplates.findAll(),
    cols.settings.findAll(),
    cols.privacyRequests.findAll({}, { sort: { requestedAt: -1 }, limit: 50 }),
    cols.retentionRuns.findAll({}, { sort: { startedAt: -1 }, limit: 20 }),
  ]);

  const roleKeyById = new Map(roleDocs.map((r) => [r.id, r.key]));
  const roleMap = new Map<string, string[]>();
  for (const r of staffRoleDocs) {
    const key = roleKeyById.get(r.roleId);
    if (!key) continue;
    const arr = roleMap.get(r.staffUserId) ?? [];
    arr.push(key);
    roleMap.set(r.staffUserId, arr);
  }

  return {
    staff: staffRows.map((s) => ({
      ...s,
      roles: roleMap.get(s.id) ?? [],
    })),
    contentPages: pagesList,
    faqs: faqsList,
    stories: storiesList,
    plans: plansList,
    lookups: lookupsList,
    templates: templatesList,
    settings: settingsList,
    privacyRequests: privacyList,
    retentionRuns: retentionList,
  };
}

export async function adminUpsertContentPage(
  principal: StaffPrincipal,
  input: {
    slug: string;
    locale?: string;
    title: string;
    bodyMd: string;
    status: "draft" | "published";
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P34");
  const locale = input.locale ?? "en";

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const id = generateId();
    await txCols.contentPages.updateOne(
      { slug: input.slug, locale },
      {
        $setOnInsert: { _id: id, id, slug: input.slug, locale },
        $set: {
          title: input.title.trim(),
          bodyMd: input.bodyMd,
          status: input.status,
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.content_page_upsert",
      entityType: "content_page",
      entityId: `${input.slug}:${locale}`,
      outcome: "success",
      metadata: { status: input.status },
    });
  }, db);

  if (!input.db) sharedCache.invalidatePrefix("public:");
}

export async function adminUpsertPlan(
  principal: StaffPrincipal,
  input: {
    id?: string;
    key: string;
    name: string;
    pricePaise: number;
    gstRateBp?: number;
    validityDays: number;
    inclusions: string[];
    isPublic: boolean;
    active: boolean;
    sortOrder?: number;
    now?: number;
    db?: Db;
  },
): Promise<{ id: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P35");

  if (input.pricePaise <= 0 || input.validityDays <= 0) {
    throw new ValidationError("Price and validity days must be positive.");
  }

  const key = input.key.trim().toLowerCase();
  const id = input.id?.trim() || generateId();

  const savedId = await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const existing = await txCols.plans.findOne({ key }, { projection: { id: 1 } });
    const targetId = existing?.id ?? id;

    await txCols.plans.updateOne(
      { key },
      {
        $setOnInsert: { _id: targetId, id: targetId, key },
        $set: {
          name: input.name.trim(),
          pricePaise: input.pricePaise,
          gstRateBp: input.gstRateBp ?? 1800,
          validityDays: input.validityDays,
          inclusions: JSON.stringify(input.inclusions),
          isPublic: input.isPublic ? 1 : 0,
          active: input.active ? 1 : 0,
          sortOrder: input.sortOrder ?? 0,
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.plan_upsert",
      entityType: "plan",
      entityId: input.key,
      outcome: "success",
      metadata: { isPublic: input.isPublic, active: input.active },
    });

    return targetId;
  }, db);

  if (!input.db) sharedCache.invalidatePrefix("public:");
  return { id: savedId };
}

export async function adminUpsertSetting(
  principal: StaffPrincipal,
  key: string,
  valueJson: unknown,
  options: { now?: number; db?: Db } = {},
): Promise<void> {
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P39");

  const allowedKeys = new Set([
    "min_age_female",
    "min_age_male",
    "max_call_attempts",
    "office_hours",
    "sla.first_call_hours",
    "intro_parallel_cap",
    "photo_min_count",
    "photo_max_count",
  ]);
  if (!allowedKeys.has(key)) {
    throw new ValidationError(`Unsupported setting key '${key}'`);
  }

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.settings.updateOne(
      { key },
      {
        $setOnInsert: { _id: key, key },
        $set: {
          value: JSON.stringify(valueJson),
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.setting_update",
      entityType: "setting",
      entityId: key,
      outcome: "success",
    });
  }, db);
}

export async function adminListAuditLogs(
  principal: StaffPrincipal,
  options: { actionFilter?: string; limit?: number; db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  assertStaffPermission(principal, "P38");
  const limit = Math.min(Math.max(options.limit ?? 80, 1), 200);

  return cols.auditLog.findAll(
    options.actionFilter ? { action: options.actionFilter } : {},
    {
      sort: { id: -1 },
      limit,
      projection: {
        _id: 0,
        id: 1,
        at: 1,
        actorType: 1,
        actorId: 1,
        action: 1,
        entityType: 1,
        entityId: 1,
        caseId: 1,
        outcome: 1,
        afterHours: 1,
        metadata: 1,
      },
    },
  );
}

export async function adminRunRetentionJob(
  principal: StaffPrincipal,
  input: {
    jobKey: "abandoned_drafts" | "expired_exports";
    mode: "preview" | "execute";
    previewRunId?: string | null;
    confirmText?: string | null;
    now?: number;
    db?: Db;
  },
): Promise<{ runId: string; candidateCount: number; affectedCount: number }> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, input.mode === "preview" ? "P40" : "P41");

  if (input.mode === "execute") {
    if (!input.previewRunId) {
      throw new ValidationError("Retention execute requires a prior previewRunId.");
    }
    if ((input.confirmText ?? "").trim().toUpperCase() !== "EXECUTE") {
      throw new ValidationError("Type EXECUTE to confirm retention execution.");
    }
  }

  let candidateIds: string[] = [];
  if (input.jobKey === "abandoned_drafts") {
    const cutoff = now - 90 * 24 * 60 * 60 * 1000;
    const rows = await cols.intakeDrafts.findAll(
      { updatedAt: { $lte: cutoff } },
      { projection: { id: 1 } },
    );
    candidateIds = rows.map((r) => r.id);
  } else {
    const rows = await cols.privacyRequests.findAll(
      { kind: "export", requestedAt: { $lte: now - 7 * 24 * 60 * 60 * 1000 } },
      { projection: { id: 1 } },
    );
    candidateIds = rows.map((r) => r.id);
  }

  let affectedCount = 0;
  const runId = generateId();

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    if (
      input.mode === "execute" &&
      candidateIds.length > 0 &&
      input.jobKey === "abandoned_drafts"
    ) {
      const res = await txCols.intakeDrafts.deleteMany({ id: { $in: candidateIds } });
      affectedCount = res.deletedCount;
    }

    await txCols.retentionRuns.insertOne({
      _id: runId,
      id: runId,
      jobKey: input.jobKey,
      mode: input.mode,
      previewRunId: input.previewRunId ?? null,
      startedBy: principal.staffId,
      startedAt: now,
      finishedAt: now,
      candidateCount: candidateIds.length,
      affectedCount,
      report: JSON.stringify({ ids: candidateIds }),
    });

    await writeAuditInTx(principal, txDb, {
      action: input.mode === "preview" ? "retention.preview" : "retention.execute",
      entityType: "retention_run",
      entityId: runId,
      outcome: "success",
      metadata: {
        jobKey: input.jobKey,
        candidateCount: candidateIds.length,
        affectedCount,
      },
    });
  }, db);

  return { runId, candidateCount: candidateIds.length, affectedCount };
}

export async function adminHandlePrivacyRequest(
  principal: StaffPrincipal,
  requestId: string,
  input: {
    status: "in_progress" | "completed" | "rejected";
    legalHoldReason?: string | null;
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P42");

  const reqRow = await cols.privacyRequests.findOne({ id: requestId });
  if (!reqRow) throw new NotFoundError("Privacy request not found");

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    if (
      input.status === "completed" &&
      reqRow.kind === "delete_profile" &&
      reqRow.profileId
    ) {
      await txCols.profiles.updateOne(
        { id: reqRow.profileId },
        { $set: { deletedAt: now, updatedAt: now, pausedAt: now } },
      );
    }

    await txCols.privacyRequests.updateOne(
      { id: requestId },
      {
        $set: {
          status: input.status,
          legalHoldReason: input.legalHoldReason?.trim() || null,
          completedAt:
            input.status === "completed" || input.status === "rejected" ? now : null,
          handledBy: principal.staffId,
        },
      },
    );

    await writeAuditInTx(principal, txDb, {
      action: "privacy.request_handled",
      entityType: "privacy_request",
      entityId: requestId,
      outcome: "success",
      metadata: { status: input.status, kind: reqRow.kind },
    });
  }, db);
}

export async function adminUpsertFaq(
  principal: StaffPrincipal,
  input: {
    id?: string;
    locale?: string;
    category?: string;
    question: string;
    answerMd: string;
    sortOrder?: number;
    published: boolean;
    now?: number;
    db?: Db;
  },
): Promise<{ id: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P34");
  const id = input.id?.trim() || generateId();

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.faqItems.updateOne(
      { id },
      {
        $setOnInsert: {
          _id: id,
          id,
          locale: input.locale ?? "en",
        },
        $set: {
          category: input.category ?? "general",
          question: input.question.trim(),
          answerMd: input.answerMd.trim(),
          sortOrder: input.sortOrder ?? 0,
          published: input.published ? 1 : 0,
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.faq_upsert",
      entityType: "faq_item",
      entityId: id,
      outcome: "success",
    });
  }, db);

  if (!input.db) sharedCache.invalidatePrefix("public:");
  return { id };
}

export async function adminUpsertSuccessStory(
  principal: StaffPrincipal,
  input: {
    id?: string;
    locale?: string;
    title: string;
    summaryMd: string;
    consentEvidenceRef: string;
    published: boolean;
    now?: number;
    db?: Db;
  },
): Promise<{ id: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P34");
  if (!input.consentEvidenceRef.trim()) {
    throw new ValidationError(
      "Written consent evidence reference is mandatory before storing a story.",
    );
  }
  const id = input.id?.trim() || generateId();

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.successStories.updateOne(
      { id },
      {
        $setOnInsert: {
          _id: id,
          id,
          locale: input.locale ?? "en",
        },
        $set: {
          title: input.title.trim(),
          summaryMd: input.summaryMd.trim(),
          consentEvidenceRef: input.consentEvidenceRef.trim(),
          published: input.published ? 1 : 0,
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.story_upsert",
      entityType: "success_story",
      entityId: id,
      outcome: "success",
    });
  }, db);

  if (!input.db) sharedCache.invalidatePrefix("public:");
  return { id };
}

export async function adminUpsertLookupItem(
  principal: StaffPrincipal,
  input: {
    id?: string;
    listKey: string;
    parentId?: string | null;
    labelEn: string;
    labelTe?: string | null;
    labelHi?: string | null;
    rank?: number;
    active: boolean;
    now?: number;
    db?: Db;
  },
): Promise<{ id: string }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P36");
  const id = input.id?.trim() || generateId();

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.lookupItems.updateOne(
      { id },
      {
        $setOnInsert: {
          _id: id,
          id,
          listKey: input.listKey,
          parentId: input.parentId || null,
        },
        $set: {
          labelEn: input.labelEn.trim(),
          labelTe: input.labelTe?.trim() || null,
          labelHi: input.labelHi?.trim() || null,
          rank: input.rank ?? 0,
          active: input.active ? 1 : 0,
          updatedAt: now,
        },
      },
      { upsert: true },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.lookup_upsert",
      entityType: "lookup_item",
      entityId: id,
      outcome: "success",
    });
  }, db);

  if (!input.db) sharedCache.invalidatePrefix("public:");
  return { id };
}

export interface AdminDashboardMetrics {
  totalUsers: number;
  activeUsers: number;
  newRegistrations7d: number;
  totalProfiles: number;
  pendingProfileApprovals: number;
  approvedProfiles: number;
  rejectedProfiles: number;
  openEventEnquiries: number;
  openContactMessages: number;
  pendingPhotoModeration: number;
  pendingPrivacyRequests: number;
  bridesCount: number;
  groomsCount: number;
  totalRevenuePaise: number;
  paidReceiptsCount: number;
  mutualMatchesCount: number;
  upcomingMeetingsCount: number;
  pendingVerificationList: Array<{
    accountId: string;
    subjectName: string;
    refCode: string;
    gender: string;
    phone: string;
    createdAt: number;
  }>;
  recentPayments: Array<{
    id: string;
    receiptNo: string;
    amountPaise: number;
    mode: string;
    receivedOn: string;
    subjectName: string;
    accountId: string | null;
  }>;
}

export async function getAdminDashboardMetrics(
  principal: StaffPrincipal,
  options: { now?: number; db?: Db } = {},
): Promise<AdminDashboardMetrics> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const pendingStates = [
    "Submitted",
    "DeskCallPending",
    "Called",
    "ConsentVerified",
    "PaymentPending",
    "PaymentConfirmed",
    "Approved",
    "Stage2Open",
    "Stage2Received",
    "UnderReview",
  ];
  const verifiedStates = [
    "Active",
    "MatchSuggested",
    "MemberInterested",
    "CounterpartyFlagged",
    "BothConsented",
    "MeetingScheduled",
  ];

  const [
    totalUsers,
    activeUsers,
    newRegistrations7d,
    totalProfiles,
    pendingProfileApprovals,
    approvedProfiles,
    rejectedProfiles,
    openEventEnquiries,
    openContactMessages,
    pendingPhotoModeration,
    pendingPrivacyRequests,
    bridesCount,
    groomsCount,
    mutualMatchesCount,
    upcomingMeetingsCount,
    verifiedLedgerRows,
    pendingCases,
  ] = await Promise.all([
    cols.accounts.countDocuments({ deletedAt: null }),
    cols.accounts.countDocuments({ deletedAt: null, status: "active" }),
    cols.accounts.countDocuments({ deletedAt: null, createdAt: { $gte: sevenDaysAgo } }),
    cols.profiles.countDocuments({ deletedAt: null }),
    cols.cases.countDocuments({ state: { $in: pendingStates } }),
    cols.cases.countDocuments({ state: { $in: verifiedStates } }),
    cols.cases.countDocuments({ state: "Closed", closedOutcome: "Rejected" }),
    cols.eventEnquiries.countDocuments({ status: "new" }),
    cols.contactMessages.countDocuments({ status: "new" }),
    cols.photos.countDocuments({ moderationStatus: "pending", deletedAt: null }),
    cols.privacyRequests.countDocuments({ status: { $in: ["requested", "in_progress"] } }),
    cols.profiles.countDocuments({ deletedAt: null, gender: "female" }),
    cols.profiles.countDocuments({ deletedAt: null, gender: "male" }),
    cols.introductions.countDocuments({}),
    cols.meetings.countDocuments({ status: "scheduled" }),
    cols.paymentLedgerEntries.findAll(
      { status: { $ne: "voided" } },
      { sort: { recordedAt: -1 } },
    ),
    cols.cases.findAll(
      { state: { $in: pendingStates } },
      { sort: { createdAt: -1 }, limit: 6 },
    ),
  ]);

  const totalRevenuePaise = verifiedLedgerRows.reduce((sum, r) => sum + r.amountPaise, 0);
  const paidReceiptsCount = verifiedLedgerRows.length;
  const recentLedgerSlice = verifiedLedgerRows.slice(0, 5);

  const relatedCaseIds = new Set<string>();
  const relatedProfileIds = new Set<string>();
  const relatedAccountIds = new Set<string>();
  for (const c of pendingCases) {
    relatedProfileIds.add(c.profileId);
    relatedAccountIds.add(c.accountId);
  }
  for (const l of recentLedgerSlice) {
    relatedCaseIds.add(l.caseId);
  }

  const extraCases =
    relatedCaseIds.size > 0
      ? await cols.cases.findAll({ id: { $in: Array.from(relatedCaseIds) } })
      : [];
  for (const c of extraCases) {
    relatedProfileIds.add(c.profileId);
    relatedAccountIds.add(c.accountId);
  }

  const [relProfiles, relAccounts] = await Promise.all([
    relatedProfileIds.size > 0
      ? cols.profiles.findAll({ id: { $in: Array.from(relatedProfileIds) } })
      : Promise.resolve([]),
    relatedAccountIds.size > 0
      ? cols.accounts.findAll({ id: { $in: Array.from(relatedAccountIds) } })
      : Promise.resolve([]),
  ]);

  const caseMap = new Map(extraCases.map((c) => [c.id, c]));
  const profileMap = new Map(relProfiles.map((p) => [p.id, p]));
  const accountMap = new Map(relAccounts.map((a) => [a.id, a]));

  const pendingVerificationList = pendingCases.map((c) => {
    const prof = profileMap.get(c.profileId);
    const acct = accountMap.get(c.accountId);
    return {
      accountId: c.accountId,
      subjectName: prof?.subjectName ?? acct?.fullName ?? "Member",
      refCode: c.refCode,
      gender: prof?.gender ?? "unknown",
      phone: acct ? decryptAdminPhone(acct.id, acct.phoneEnc, acct.phoneLast4) : "Not set",
      createdAt: c.createdAt,
    };
  });

  const recentPayments = recentLedgerSlice.map((l) => {
    const c = caseMap.get(l.caseId);
    const prof = c ? profileMap.get(c.profileId) : null;
    const acct = c ? accountMap.get(c.accountId) : null;
    return {
      id: l.id,
      receiptNo: l.receiptNo ?? "—",
      amountPaise: l.amountPaise,
      mode: l.mode,
      receivedOn: l.receivedOn,
      subjectName: prof?.subjectName ?? acct?.fullName ?? "Member",
      accountId: c?.accountId ?? null,
    };
  });

  return {
    totalUsers,
    activeUsers,
    newRegistrations7d,
    totalProfiles,
    pendingProfileApprovals,
    approvedProfiles,
    rejectedProfiles,
    openEventEnquiries,
    openContactMessages,
    pendingPhotoModeration,
    pendingPrivacyRequests,
    bridesCount,
    groomsCount,
    totalRevenuePaise,
    paidReceiptsCount,
    mutualMatchesCount,
    upcomingMeetingsCount,
    pendingVerificationList,
    recentPayments,
  };
}

export interface AdminUserProfileItem {
  accountId: string;
  fullName: string;
  email: string | null;
  phoneMasked: string;
  phoneE164: string;
  accountStatus: string;
  accountCreatedAt: number;
  lastLoginAt: number | null;
  profileId: string | null;
  subjectName: string | null;
  gender: string | null;
  relationship: string | null;
  educationSummary: string | null;
  occupationSummary: string | null;
  showcasePublic: boolean;
  isMatchable: boolean;
  caseId: string | null;
  refCode: string | null;
  caseState: string | null;
  closedOutcome: string | null;
  caseVersion: number | null;
  photoCount: number;
  approvedPhotoCount: number;
  primaryPhotoPreviewUrl: string | null;
  amountPaidPaise: number;
  amountPendingPaise: number;
  feeTotalPaise: number;
  paymentStatus: "Paid" | "Pending";
  biodataSubmitted: boolean;
}

export async function listAdminUsersAndProfiles(
  principal: StaffPrincipal,
  options: {
    search?: string;
    accountStatus?: "all" | "active" | "suspended";
    approvalFilter?: "all" | "pending" | "approved" | "rejected" | "no_profile";
    page?: number;
    pageSize?: number;
    now?: number;
    db?: Db;
  } = {},
): Promise<{
  items: AdminUserProfileItem[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, options.pageSize ?? 15));

  const accountDocs = await cols.accounts.findAll(
    { deletedAt: null },
    { sort: { createdAt: -1 } },
  );
  const acctIds = accountDocs.map((a) => a.id);

  const profileDocs =
    acctIds.length > 0
      ? await cols.profiles.findAll({ accountId: { $in: acctIds }, deletedAt: null })
      : [];
  const profileIds = profileDocs.map((p) => p.id);
  const caseIds = profileDocs
    .map((p) => p.currentCaseId)
    .filter((id): id is string => Boolean(id));

  const [caseDocs, photoDocs, ledgerDocs, biodataDocs] = await Promise.all([
    caseIds.length > 0
      ? cols.cases.findAll({ id: { $in: caseIds } })
      : Promise.resolve([] as Awaited<ReturnType<typeof cols.cases.findAll>>),
    profileIds.length > 0
      ? cols.photos.findAll(
          { profileId: { $in: profileIds }, deletedAt: null },
          { sort: { isPrimary: -1, sortOrder: 1 } },
        )
      : Promise.resolve([] as Awaited<ReturnType<typeof cols.photos.findAll>>),
    caseIds.length > 0
      ? cols.paymentLedgerEntries.findAll({ caseId: { $in: caseIds }, status: { $ne: "voided" } })
      : Promise.resolve([] as Awaited<ReturnType<typeof cols.paymentLedgerEntries.findAll>>),
    profileIds.length > 0
      ? cols.profileBiodata.findAll(
          { profileId: { $in: profileIds } },
          { projection: { profileId: 1, submittedAt: 1 } },
        )
      : Promise.resolve([] as Awaited<ReturnType<typeof cols.profileBiodata.findAll>>),
  ]);

  const paidByCase = new Map<string, number>();
  for (const le of ledgerDocs) {
    paidByCase.set(le.caseId, (paidByCase.get(le.caseId) ?? 0) + le.amountPaise);
  }
  const biodataSubmittedSet = new Set(
    biodataDocs.filter((b) => b.submittedAt != null).map((b) => b.profileId),
  );

  const profilesByAcct = new Map<string, typeof profileDocs>();
  for (const p of profileDocs) {
    const arr = profilesByAcct.get(p.accountId) ?? [];
    arr.push(p);
    profilesByAcct.set(p.accountId, arr);
  }
  const caseById = new Map(caseDocs.map((c) => [c.id, c]));
  const photoStatsByProfile = new Map<
    string,
    { total: number; approved: number; primaryId: string | null }
  >();
  for (const ph of photoDocs) {
    const cur = photoStatsByProfile.get(ph.profileId) ?? {
      total: 0,
      approved: 0,
      primaryId: null,
    };
    cur.total += 1;
    if (ph.moderationStatus === "approved") cur.approved += 1;
    if (!cur.primaryId) cur.primaryId = ph.id;
    photoStatsByProfile.set(ph.profileId, cur);
  }

  const hydrated: AdminUserProfileItem[] = [];
  for (const a of accountDocs) {
    const email = a.emailEnc
      ? decryptField("accounts", "email_enc", a.id, asBuffer(a.emailEnc))
      : null;
    const phoneE164 = decryptAdminPhone(a.id, a.phoneEnc, a.phoneLast4);
    const acctProfiles = profilesByAcct.get(a.id) ?? [];
    if (acctProfiles.length === 0) {
      hydrated.push({
        accountId: a.id,
        fullName: a.fullName,
        email,
        phoneMasked: phoneE164,
        phoneE164,
        accountStatus: a.status,
        accountCreatedAt: a.createdAt,
        lastLoginAt: a.lastLoginAt,
        profileId: null,
        subjectName: null,
        gender: null,
        relationship: null,
        educationSummary: null,
        occupationSummary: null,
        showcasePublic: false,
        isMatchable: false,
        caseId: null,
        refCode: null,
        caseState: null,
        closedOutcome: null,
        caseVersion: null,
        photoCount: 0,
        approvedPhotoCount: 0,
        primaryPhotoPreviewUrl: null,
        amountPaidPaise: 0,
        amountPendingPaise: 0,
        feeTotalPaise: 0,
        paymentStatus: "Pending",
        biodataSubmitted: false,
      });
    } else {
      for (const p of acctProfiles) {
        const c = p.currentCaseId ? caseById.get(p.currentCaseId) ?? null : null;
        const pStats = photoStatsByProfile.get(p.id);
        const cExt = c as (typeof c & { feeTotalPaise?: number; amountPaidPaise?: number }) | null;
        const feeTotalPaise = cExt?.feeTotalPaise ?? 100000;
        const ledgerPaid = c ? (paidByCase.get(c.id) ?? 0) : 0;
        const amountPaidPaise = Math.max(ledgerPaid, cExt?.amountPaidPaise ?? 0);
        const amountPendingPaise = Math.max(0, feeTotalPaise - amountPaidPaise);
        const paymentStatus: "Paid" | "Pending" =
          amountPaidPaise > 0 && amountPendingPaise === 0 ? "Paid" : "Pending";
        const biodataSubmitted =
          biodataSubmittedSet.has(p.id) ||
          Boolean(
            c &&
              [
                "Stage2Received",
                "UnderReview",
                "Active",
                "MatchSuggested",
                "MemberInterested",
                "CounterpartyFlagged",
                "BothConsented",
                "MeetingScheduled",
              ].includes(c.state),
          );
        hydrated.push({
          accountId: a.id,
          fullName: a.fullName,
          email,
          phoneMasked: phoneE164,
          phoneE164,
          accountStatus: a.status,
          accountCreatedAt: a.createdAt,
          lastLoginAt: a.lastLoginAt,
          profileId: p.id,
          subjectName: p.subjectName,
          gender: p.gender,
          relationship: p.relationship,
          educationSummary: p.educationSummary,
          occupationSummary: p.occupationSummary,
          showcasePublic: Boolean(p.showcasePublic),
          isMatchable: Boolean(p.isMatchable),
          caseId: c?.id ?? null,
          refCode: c?.refCode ?? null,
          caseState: c?.state ?? null,
          closedOutcome: c?.closedOutcome ?? null,
          caseVersion: c?.version ?? null,
          photoCount: pStats?.total ?? 0,
          approvedPhotoCount: pStats?.approved ?? 0,
          primaryPhotoPreviewUrl: pStats?.primaryId
            ? `${signFileAccessUrl(pStats.primaryId, principal.sessionId, "thumb", 300, now).url}&actor=admin`
            : null,
          amountPaidPaise,
          amountPendingPaise,
          feeTotalPaise,
          paymentStatus,
          biodataSubmitted,
        });
      }
    }
  }

  const searchQ = (options.search ?? "").trim().toLowerCase();
  const statusFilter = options.accountStatus ?? "all";
  const approvalFilter = options.approvalFilter ?? "all";

  const filtered = hydrated.filter((item) => {
    if (statusFilter !== "all" && item.accountStatus !== statusFilter) {
      return false;
    }
    if (approvalFilter === "no_profile" && item.profileId !== null) return false;
    if (approvalFilter === "approved") {
      if (
        !item.caseState ||
        ![
          "Approved",
          "Stage2Open",
          "Active",
          "MatchSuggested",
          "MemberInterested",
          "CounterpartyFlagged",
          "BothConsented",
          "MeetingScheduled",
        ].includes(item.caseState)
      ) {
        return false;
      }
    }
    if (approvalFilter === "rejected") {
      if (!(item.caseState === "Closed" && item.closedOutcome === "Rejected")) return false;
    }
    if (approvalFilter === "pending") {
      if (
        !item.caseState ||
        [
          "Approved",
          "Stage2Open",
          "Active",
          "MatchSuggested",
          "MemberInterested",
          "CounterpartyFlagged",
          "BothConsented",
          "MeetingScheduled",
          "Closed",
        ].includes(item.caseState)
      ) {
        return false;
      }
    }
    if (searchQ) {
      const hay = [
        item.fullName,
        item.email ?? "",
        item.phoneE164,
        item.phoneMasked,
        item.subjectName ?? "",
        item.refCode ?? "",
        item.occupationSummary ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return { items, total, page, pageSize };
}

export async function adminSetUserAccountStatus(
  principal: StaffPrincipal,
  input: {
    accountId: string;
    status: "active" | "suspended";
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  const existing = await cols.accounts.findOne(
    { id: input.accountId, deletedAt: null },
    { projection: { id: 1, status: 1 } },
  );
  if (!existing) throw new NotFoundError("User account not found");

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.accounts.updateOne(
      { id: input.accountId },
      { $set: { status: input.status, updatedAt: now } },
    );

    if (input.status === "suspended") {
      await txCols.memberSessions.updateMany(
        { accountId: input.accountId, revokedAt: null },
        { $set: { revokedAt: now, revokedReason: "admin_suspended" } },
      );
    }

    await writeAuditInTx(principal, txDb, {
      action: `admin.user_${input.status}`,
      entityType: "account",
      entityId: input.accountId,
      outcome: "success",
    });
  }, db);
}

export async function adminUpdatePermittedProfileInfo(
  principal: StaffPrincipal,
  input: {
    profileId: string;
    educationSummary?: string | null;
    occupationSummary?: string | null;
    showcasePublic?: boolean;
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  const prof = await cols.profiles.findOne({ id: input.profileId, deletedAt: null });
  if (!prof) throw new NotFoundError("Profile not found");

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.profiles.updateOne(
      { id: input.profileId },
      {
        $set: {
          educationSummary:
            input.educationSummary !== undefined
              ? input.educationSummary?.trim() || null
              : prof.educationSummary,
          occupationSummary:
            input.occupationSummary !== undefined
              ? input.occupationSummary?.trim() || null
              : prof.occupationSummary,
          showcasePublic:
            input.showcasePublic !== undefined
              ? input.showcasePublic
                ? 1
                : 0
              : prof.showcasePublic,
          updatedAt: now,
        },
      },
    );

    await writeAuditInTx(principal, txDb, {
      action: "admin.profile_permitted_edit",
      entityType: "profile",
      entityId: input.profileId,
      caseId: prof.currentCaseId,
      outcome: "success",
    });
  }, db);
}

export async function adminUpdateCasePayment(
  principal: StaffPrincipal,
  input: {
    caseId: string;
    feeTotalPaise: number;
    amountPaidPaise: number;
    processAction?: "save" | "accept" | "reject";
    now?: number;
    db?: Db;
  },
): Promise<{ state: string; paymentStatus: "Paid" | "Pending" }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const caseRow = await txCols.cases.findOne({ id: input.caseId });
    if (!caseRow) throw new NotFoundError("Case not found");

    const existingFee = (caseRow as { feeTotalPaise?: number }).feeTotalPaise ?? 0;
    const existingPaid = (caseRow as { amountPaidPaise?: number }).amountPaidPaise ?? 0;
    const feeTotalPaise =
      input.processAction === "accept" && existingFee > 0 && input.feeTotalPaise <= 0
        ? existingFee
        : Math.max(0, Math.round(input.feeTotalPaise));
    const amountPaidPaise =
      input.processAction === "accept"
        ? Math.max(existingPaid, Math.round(input.amountPaidPaise))
        : Math.max(0, Math.round(input.amountPaidPaise));
    const pendingPaise = Math.max(0, feeTotalPaise - amountPaidPaise);
    const paymentStatus: "Paid" | "Pending" =
      amountPaidPaise > 0 && pendingPaise === 0 ? "Paid" : "Pending";

    let nextState = caseRow.state;
    const updates: Record<string, unknown> = {
      feeTotalPaise,
      amountPaidPaise,
      updatedAt: now,
    };

    if (input.processAction === "accept") {
      if (
        [
          "Submitted",
          "DeskCallPending",
          "Called",
          "ConsentVerified",
          "PaymentPending",
          "PaymentConfirmed",
          "Approved",
        ].includes(caseRow.state)
      ) {
        nextState = "Stage2Open";
        updates.state = "Stage2Open";
        updates.stage2OpenedAt = now;
        updates.version = caseRow.version + 1;
      }
    } else if (input.processAction === "reject") {
      nextState = "Closed";
      updates.state = "Closed";
      updates.closedOutcome = "Rejected";
      updates.closedAt = now;
      updates.version = caseRow.version + 1;
    }

    await txCols.cases.updateOne({ id: caseRow.id }, { $set: updates });

    const existingLedger = await txCols.paymentLedgerEntries.findAll(
      { caseId: caseRow.id, status: { $ne: "voided" } },
      { projection: { amountPaise: 1 } },
    );
    const ledgerPaidSum = existingLedger.reduce((sum, r) => sum + r.amountPaise, 0);
    if (amountPaidPaise > ledgerPaidSum) {
      const deltaPaise = amountPaidPaise - ledgerPaidSum;
      const entryId = generateId();
      const istDate = new Date(now + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await txCols.paymentLedgerEntries.insertOne({
        _id: entryId,
        id: entryId,
        caseId: caseRow.id,
        planId: caseRow.planId ?? "custom",
        amountPaise: deltaPaise,
        mode: "cash",
        transactionRef: null,
        receivedOn: istDate,
        status: "verified",
        recordedBy: principal.staffId,
        recordedAt: now,
        verifiedBy: principal.staffId,
        verifiedAt: now,
        receiptNo: `LP-REC-${caseRow.refCode}-${String(now).slice(-4)}`,
        notes: "Recorded from Users & Profiles",
        voidReason: null,
        voidedBy: null,
        voidedAt: null,
        voidVerifiedBy: null,
        voidVerifiedAt: null,
        amountOverrideReason: null,
      });
    }

    if (input.processAction === "accept") {
      await enqueueNotificationInTx(principal, txDb, {
        accountId: caseRow.accountId,
        templateKey: "stage2_unlocked",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    } else if (input.processAction === "reject") {
      await txCols.profiles.updateOne(
        { id: caseRow.profileId },
        { $set: { isMatchable: 0, showcasePublic: 0, updatedAt: now } },
      );
      await enqueueNotificationInTx(principal, txDb, {
        accountId: caseRow.accountId,
        templateKey: "case_closed",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
    }

    await writeAuditInTx(principal, txDb, {
      action: "admin.payment_updated",
      entityType: "case",
      entityId: caseRow.id,
      caseId: caseRow.id,
      outcome: "success",
      metadata: { feeTotalPaise, amountPaidPaise, paymentStatus, processAction: input.processAction ?? "save" },
    });

    return { state: nextState, paymentStatus };
  }, db);
}

export async function adminReviewProfileDecision(
  principal: StaffPrincipal,
  input: {
    caseId: string;
    decision: "approve" | "reject" | "request_changes";
    reason?: string | null;
    now?: number;
    db?: Db;
  },
): Promise<{ state: string; version: number }> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const caseRow = await txCols.cases.findOne({ id: input.caseId });
    if (!caseRow) throw new NotFoundError("Case not found");

    if (caseRow.state === "Closed") {
      throw new ConflictError("Closed cases cannot be modified");
    }

    const nextVersion = caseRow.version + 1;

    if (input.decision === "reject") {
      const reason = input.reason?.trim() || "Rejected by administrator";
      await txCols.cases.updateOne(
        { id: caseRow.id },
        {
          $set: {
            state: "Closed",
            closedOutcome: "Rejected",
            closedReasonCode: reason.slice(0, 64),
            closedAt: now,
            version: nextVersion,
            updatedAt: now,
          },
        },
      );

      await txCols.profiles.updateOne(
        { id: caseRow.profileId },
        { $set: { isMatchable: 0, showcasePublic: 0, updatedAt: now } },
      );

      const tId = generateId();
      await txCols.caseTransitions.insertOne({
        _id: tId,
        id: tId,
        caseId: caseRow.id,
        transitionId: "T35",
        fromState: caseRow.state,
        toState: "Closed",
        closedOutcome: "Rejected",
        actorType: "staff",
        actorId: principal.staffId,
        reasonCode: "admin_rejected",
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      });

      await enqueueNotificationInTx(principal, txDb, {
        accountId: caseRow.accountId,
        templateKey: "case_closed",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });

      await writeAuditInTx(principal, txDb, {
        action: "admin.profile_rejected",
        entityType: "case",
        entityId: caseRow.id,
        caseId: caseRow.id,
        outcome: "success",
      });

      return { state: "Closed", version: nextVersion };
    }

    if (input.decision === "request_changes") {
      const reason = input.reason?.trim() || "Please review and update your biodata details.";
      await txCols.cases.updateOne(
        { id: caseRow.id },
        {
          $set: {
            state: "Stage2Open",
            version: nextVersion,
            updatedAt: now,
          },
        },
      );

      await txCols.profiles.updateOne(
        { id: caseRow.profileId },
        { $set: { isMatchable: 0, updatedAt: now } },
      );

      const tId = generateId();
      await txCols.caseTransitions.insertOne({
        _id: tId,
        id: tId,
        caseId: caseRow.id,
        transitionId: "T36",
        fromState: caseRow.state,
        toState: "Stage2Open",
        closedOutcome: null,
        actorType: "staff",
        actorId: principal.staffId,
        reasonCode: reason.slice(0, 64),
        notesEnc: null,
        requestId: principal.requestId,
        createdAt: now,
      });

      await enqueueNotificationInTx(principal, txDb, {
        accountId: caseRow.accountId,
        templateKey: "stage2_unlocked",
        channel: "in_app",
        vars: { ref: `${caseRow.refCode} — Changes requested: ${reason}` },
        now,
      });

      await writeAuditInTx(principal, txDb, {
        action: "admin.profile_changes_requested",
        entityType: "case",
        entityId: caseRow.id,
        caseId: caseRow.id,
        outcome: "success",
        metadata: { reason },
      });

      return { state: "Stage2Open", version: nextVersion };
    }

    // Unified biodata flow: approving verifies and activates the user directly for matchmaking
    const targetState = "Active";
    const transitionId = "T20";

    await txCols.cases.updateOne(
      { id: caseRow.id },
      {
        $set: {
          state: targetState,
          stage2OpenedAt: caseRow.stage2OpenedAt ?? now,
          activatedAt: now,
          membershipExpiresAt: now + 180 * 24 * 60 * 60 * 1000,
          version: nextVersion,
          updatedAt: now,
        },
      },
    );

    await txCols.profiles.updateOne(
      { id: caseRow.profileId },
      { $set: { isMatchable: 1, activatedAt: now, updatedAt: now } },
    );

    // Approve any pending photos automatically when activating profile
    await txCols.photos.updateMany(
      { profileId: caseRow.profileId, deletedAt: null, moderationStatus: "pending" },
      { $set: { moderationStatus: "approved", moderatedBy: principal.staffId, moderatedAt: now } },
    );

    const tId = generateId();
    await txCols.caseTransitions.insertOne({
      _id: tId,
      id: tId,
      caseId: caseRow.id,
      transitionId,
      fromState: caseRow.state,
      toState: targetState,
      closedOutcome: null,
      actorType: "staff",
      actorId: principal.staffId,
      reasonCode: "admin_approved",
      notesEnc: null,
      requestId: principal.requestId,
      createdAt: now,
    });

    await enqueueNotificationInTx(principal, txDb, {
      accountId: caseRow.accountId,
      templateKey: "profile_active",
      channel: "in_app",
      vars: { ref: caseRow.refCode },
      now,
    });

    await writeAuditInTx(principal, txDb, {
      action: "admin.profile_activated",
      entityType: "case",
      entityId: caseRow.id,
      caseId: caseRow.id,
      outcome: "success",
    });

    return { state: targetState, version: nextVersion };
  }, db);
}

export async function adminGetBiodataDetail(
  principal: StaffPrincipal,
  profileId: string,
  options: { now?: number; db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P06");

  const profile = await cols.profiles.findOne({ id: profileId, deletedAt: null });
  if (!profile) throw new NotFoundError("Profile not found");

  const [acct, bio, pref, photoRows, lookupRows] = await Promise.all([
    cols.accounts.findOne({ id: profile.accountId }),
    cols.profileBiodata.findOne({ profileId }),
    cols.partnerPreferences.findOne({ profileId }),
    cols.photos.findAll({ profileId, deletedAt: null }),
    cols.lookupItems.findAll({}),
  ]);

  const lookupMap = new Map(lookupRows.map((row) => [row.id, row.labelEn]));
  const resolveLookup = (id: string | null | undefined) => (id ? lookupMap.get(id) ?? id : null);

  const decryptOpt = (col: string, buf: Buffer | null | undefined) =>
    buf ? decryptField("profile_biodata", col, profileId, asBuffer(buf)) : null;

  await writeAuditInTx(principal, db, {
    action: "admin.biodata_viewed",
    entityType: "profile",
    entityId: profileId,
    caseId: profile.currentCaseId,
    outcome: "success",
  });

  const prefReligionIds = pref?.religionIds ? (JSON.parse(pref.religionIds) as string[]) : [];
  const prefCasteIds = pref?.casteIds ? (JSON.parse(pref.casteIds) as string[]) : [];
  const prefDenomIds = pref?.denominationIds ? (JSON.parse(pref.denominationIds) as string[]) : [];

  return {
    profile: {
      id: profile.id,
      subjectName: profile.subjectName,
      gender: profile.gender,
      relationship: profile.relationship,
      dobIso: decryptField("profiles", "dob_enc", profile.id, asBuffer(profile.dobEnc)),
      maritalStatus: profile.maritalStatus,
      religion: resolveLookup(profile.religionId),
      community:
        resolveLookup(profile.casteId) ?? resolveLookup(profile.denominationId) ?? null,
      communityOther: profile.communityOther,
      location:
        [resolveLookup(profile.cityId), resolveLookup(profile.stateId)].filter(Boolean).join(", ") ||
        null,
      heightCm: profile.heightCm,
      motherTongue: resolveLookup(profile.motherTongueId),
      diet: profile.diet,
      smoking: profile.smoking,
      drinking: profile.drinking,
      educationSummary: profile.educationSummary,
      occupationSummary: profile.occupationSummary,
      showcasePublic: Boolean(profile.showcasePublic),
      isMatchable: Boolean(profile.isMatchable),
      currentCaseId: profile.currentCaseId,
    },
    account: acct
      ? {
          id: acct.id,
          fullName: acct.fullName,
          email: acct.emailEnc
            ? decryptField("accounts", "email_enc", acct.id, asBuffer(acct.emailEnc))
            : null,
          phone: decryptField("accounts", "phone_enc", acct.id, asBuffer(acct.phoneEnc)),
          status: acct.status,
        }
      : null,
    biodata: bio
      ? {
          fullName: bio.fullName,
          employer: bio.employer,
          annualIncome: decryptOpt("annual_income_enc", bio.annualIncomeEnc),
          hobbies: bio.hobbies,
          gotra: decryptOpt("gotra_enc", bio.gotraEnc),
          nakshatra: decryptOpt("nakshatra_enc", bio.nakshatraEnc),
          rashi: decryptOpt("rashi_enc", bio.rashiEnc),
          churchDiocese: bio.churchDiocese,
          family: decryptOpt("family_enc", bio.familyEnc)
            ? (JSON.parse(decryptOpt("family_enc", bio.familyEnc)!) as Record<string, string>)
            : null,
        }
      : null,
    preferences: pref
      ? {
          ageMin: pref.ageMin,
          ageMax: pref.ageMax,
          maritalStatuses: JSON.parse(pref.maritalStatuses) as string[],
          preferredReligion: prefReligionIds[0] ? resolveLookup(prefReligionIds[0]) : null,
          preferredCommunity:
            (prefCasteIds[0] ? resolveLookup(prefCasteIds[0]) : null) ??
            (prefDenomIds[0] ? resolveLookup(prefDenomIds[0]) : null),
          otherExpectations: pref.otherExpectations,
        }
      : null,
    photos: photoRows.map((p) => ({
      id: p.id,
      moderationStatus: p.moderationStatus,
      isPrimary: Boolean(p.isPrimary),
      width: p.width,
      height: p.height,
      previewUrl: `${signFileAccessUrl(p.id, principal.sessionId, "thumb", 300, now).url}&actor=admin`,
    })),
  };
}

export async function adminGetUserWorkspace(
  principal: StaffPrincipal,
  accountId: string,
  options: { now?: number; db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P01");

  const acct = await cols.accounts.findOne({ id: accountId, deletedAt: null });
  if (!acct) throw new NotFoundError("User account not found");

  const [profile, lookupRows, activePlans] = await Promise.all([
    cols.profiles
      .find({ accountId: acct.id, deletedAt: null }, { sort: { updatedAt: -1 }, limit: 1 })
      .next(),
    cols.lookupItems.findAll({}),
    cols.plans.findAll({ active: 1 }, { sort: { sortOrder: 1 } }),
  ]);

  const lookupMap = new Map(lookupRows.map((row) => [row.id, row.labelEn]));
  const resolveLookup = (id: string | null | undefined) => (id ? lookupMap.get(id) ?? id : null);

  const accountSummary = {
    id: acct.id,
    fullName: acct.fullName,
    email: acct.emailEnc
      ? decryptField("accounts", "email_enc", acct.id, asBuffer(acct.emailEnc))
      : null,
    phone: decryptAdminPhone(acct.id, acct.phoneEnc, acct.phoneLast4),
    status: acct.status,
    createdAt: acct.createdAt,
    lastLoginAt: acct.lastLoginAt,
  };

  if (!profile) {
    return {
      account: accountSummary,
      profile: null,
      caseInfo: null,
      biodata: null,
      preferences: null,
      photos: [],
      documents: [],
      ledgerEntries: [],
      matches: {
        mutualMatches: [],
        suggestions: [],
        candidates: [],
      },
      activePlans: activePlans.map((p) => ({
        id: p.id,
        name: p.name,
        pricePaise: p.pricePaise,
      })),
    };
  }

  const caseId = profile.currentCaseId;
  const [caseRow, bio, pref, photoRows, docRows, ledgerRows, sugRows, introRows] =
    await Promise.all([
      caseId ? cols.cases.findOne({ id: caseId }) : Promise.resolve(null),
      cols.profileBiodata.findOne({ profileId: profile.id }),
      cols.partnerPreferences.findOne({ profileId: profile.id }),
      cols.photos.findAll({ profileId: profile.id, deletedAt: null }),
      cols.documents.findAll({ profileId: profile.id, deletedAt: null }),
      caseId
        ? cols.paymentLedgerEntries.findAll({ caseId }, { sort: { recordedAt: -1 } })
        : Promise.resolve([]),
      caseId
        ? cols.suggestions.findAll({ caseId }, { sort: { createdAt: -1 }, limit: 50 })
        : Promise.resolve([]),
      caseId
        ? cols.introductions.findAll(
            { $or: [{ aCaseId: caseId }, { bCaseId: caseId }] },
            { sort: { createdAt: -1 }, limit: 50 },
          )
        : Promise.resolve([]),
    ]);

  // Fetch ranked candidates if active / matchable
  let candidates: Awaited<ReturnType<typeof findAndRankMatches>> = [];
  if (caseRow && profile.isMatchable && caseRow.state !== "Closed") {
    try {
      candidates = await findAndRankMatches(principal, caseRow.id, { now, limit: 12, db });
    } catch {
      candidates = [];
    }
  }

  // Resolve names & refs for suggestions, introductions, and ranked candidates
  const relatedCaseIds = new Set<string>();
  const suggestedCaseIds = new Set<string>();
  for (const s of sugRows) {
    relatedCaseIds.add(s.candidateCaseId);
    suggestedCaseIds.add(s.candidateCaseId);
  }
  for (const intro of introRows) {
    relatedCaseIds.add(intro.aCaseId === caseId ? intro.bCaseId : intro.aCaseId);
  }
  for (const c of candidates) {
    relatedCaseIds.add(c.candidateCaseId);
  }
  const relIdsArr = Array.from(relatedCaseIds);
  const relCases =
    relIdsArr.length > 0 ? await cols.cases.findAll({ id: { $in: relIdsArr } }) : [];
  const relProfileIds = relCases.map((c) => c.profileId);
  const relProfiles =
    relProfileIds.length > 0
      ? await cols.profiles.findAll({ id: { $in: relProfileIds } })
      : [];
  const relCaseMap = new Map(relCases.map((c) => [c.id, c]));
  const relProfileMap = new Map(relProfiles.map((p) => [p.id, p]));

  const decryptOpt = (col: string, buf: Buffer | null | undefined) =>
    buf ? decryptField("profile_biodata", col, profile.id, asBuffer(buf)) : null;

  const prefReligionIds = pref?.religionIds ? (JSON.parse(pref.religionIds) as string[]) : [];
  const prefCasteIds = pref?.casteIds ? (JSON.parse(pref.casteIds) as string[]) : [];
  const prefDenomIds = pref?.denominationIds ? (JSON.parse(pref.denominationIds) as string[]) : [];

  const nonVoidedPaid = ledgerRows
    .filter((l) => l.status !== "voided")
    .reduce((sum, l) => sum + l.amountPaise, 0);
  const feeTotalPaise =
    (caseRow as { feeTotalPaise?: number } | null)?.feeTotalPaise ?? 100000;
  const amountPaidPaise = Math.max(
    (caseRow as { amountPaidPaise?: number } | null)?.amountPaidPaise ?? 0,
    nonVoidedPaid,
  );
  const amountPendingPaise = Math.max(0, feeTotalPaise - amountPaidPaise);
  const paymentStatus: "Paid" | "Pending" =
    amountPaidPaise > 0 && amountPendingPaise === 0 ? "Paid" : "Pending";

  await writeAuditInTx(principal, db, {
    action: "admin.user_workspace_viewed",
    entityType: "account",
    entityId: acct.id,
    caseId: caseRow?.id ?? null,
    outcome: "success",
  });

  return {
    account: accountSummary,
    profile: {
      id: profile.id,
      subjectName: profile.subjectName,
      gender: profile.gender,
      relationship: profile.relationship,
      dobIso: decryptField("profiles", "dob_enc", profile.id, asBuffer(profile.dobEnc)),
      maritalStatus: profile.maritalStatus,
      religion: resolveLookup(profile.religionId),
      community:
        resolveLookup(profile.casteId) ?? resolveLookup(profile.denominationId) ?? null,
      communityOther: profile.communityOther,
      location:
        [resolveLookup(profile.cityId), resolveLookup(profile.stateId)].filter(Boolean).join(", ") ||
        null,
      heightCm: profile.heightCm,
      motherTongue: resolveLookup(profile.motherTongueId),
      diet: profile.diet,
      smoking: profile.smoking,
      drinking: profile.drinking,
      educationSummary: profile.educationSummary,
      occupationSummary: profile.occupationSummary,
      preferredCallWindow: profile.preferredCallWindow,
      callLanguage: profile.callLanguage,
      isMatchable: Boolean(profile.isMatchable),
      pausedAt: profile.pausedAt,
      createdAt: profile.createdAt,
    },
    caseInfo: caseRow
      ? {
          id: caseRow.id,
          refCode: caseRow.refCode,
          state: caseRow.state,
          version: caseRow.version,
          closedOutcome: caseRow.closedOutcome,
          feeTotalPaise,
          amountPaidPaise,
          amountPendingPaise,
          paymentStatus,
          createdAt: caseRow.createdAt,
          activatedAt: caseRow.activatedAt,
          membershipExpiresAt: caseRow.membershipExpiresAt,
        }
      : null,
    biodata: bio
      ? {
          fullName: bio.fullName,
          employer: bio.employer,
          annualIncome: decryptOpt("annual_income_enc", bio.annualIncomeEnc),
          hobbies: bio.hobbies,
          gotra: decryptOpt("gotra_enc", bio.gotraEnc),
          nakshatra: decryptOpt("nakshatra_enc", bio.nakshatraEnc),
          rashi: decryptOpt("rashi_enc", bio.rashiEnc),
          churchDiocese: bio.churchDiocese,
          family: decryptOpt("family_enc", bio.familyEnc)
            ? (JSON.parse(decryptOpt("family_enc", bio.familyEnc)!) as Record<string, string>)
            : null,
        }
      : null,
    preferences: pref
      ? {
          ageMin: pref.ageMin,
          ageMax: pref.ageMax,
          maritalStatuses: JSON.parse(pref.maritalStatuses) as string[],
          preferredReligion: prefReligionIds[0] ? resolveLookup(prefReligionIds[0]) : null,
          preferredCommunity:
            (prefCasteIds[0] ? resolveLookup(prefCasteIds[0]) : null) ??
            (prefDenomIds[0] ? resolveLookup(prefDenomIds[0]) : null),
          otherExpectations: pref.otherExpectations,
        }
      : null,
    photos: photoRows.map((p) => ({
      id: p.id,
      moderationStatus: p.moderationStatus,
      isPrimary: Boolean(p.isPrimary),
      width: p.width,
      height: p.height,
      rejectionReason: p.rejectionReason,
      previewUrl: `${signFileAccessUrl(p.id, principal.sessionId, "thumb", 300, now).url}&actor=admin`,
    })),
    documents: docRows.map((d) => ({
      id: d.id,
      kind: d.kind,
      pageCount: d.pageCount,
      moderationStatus: d.moderationStatus,
      page1Url: `${signFileAccessUrl(d.id, principal.sessionId, "page_1", 300, now).url}&actor=admin`,
    })),
    ledgerEntries: ledgerRows.map((l) => ({
      id: l.id,
      receiptNo: l.receiptNo,
      amountPaise: l.amountPaise,
      mode: l.mode,
      transactionRef: l.transactionRef,
      receivedOn: l.receivedOn,
      status: l.status,
      notes: l.notes,
      voidReason: l.voidReason,
      recordedAt: l.recordedAt,
    })),
    matches: {
      mutualMatches: introRows.map((intro) => {
        const otherCaseId = intro.aCaseId === caseId ? intro.bCaseId : intro.aCaseId;
        const oc = relCaseMap.get(otherCaseId);
        const op = oc ? relProfileMap.get(oc.profileId) : null;
        return {
          introductionId: intro.id,
          otherCaseId,
          otherAccountId: oc?.accountId ?? null,
          otherRefCode: oc?.refCode ?? "—",
          otherName: op?.subjectName ?? "Member",
          status: intro.state,
          createdAt: intro.createdAt,
        };
      }),
      suggestions: sugRows.map((s) => {
        const oc = relCaseMap.get(s.candidateCaseId);
        const op = oc ? relProfileMap.get(oc.profileId) : null;
        return {
          suggestionId: s.id,
          candidateCaseId: s.candidateCaseId,
          candidateAccountId: oc?.accountId ?? null,
          candidateRefCode: oc?.refCode ?? "—",
          candidateName: op?.subjectName ?? "Member",
          status: s.status,
          score: s.score,
          updatedAt: s.respondedAt ?? s.createdAt,
        };
      }),
      candidates: candidates.map((c) => {
        const oc = relCaseMap.get(c.candidateCaseId);
        const op = oc ? relProfileMap.get(oc.profileId) : null;
        const istYear = new Date(now + 5.5 * 60 * 60 * 1000).getUTCFullYear();
        const istMonth = new Date(now + 5.5 * 60 * 60 * 1000).getUTCMonth() + 1;
        const ageYears = op?.birthYm
          ? Math.floor((istYear * 100 + istMonth - op.birthYm) / 100)
          : null;
        return {
          candidateCaseId: c.candidateCaseId,
          candidateProfileId: c.candidateProfileId,
          candidateAccountId: oc?.accountId ?? null,
          refCode: oc?.refCode ?? "—",
          subjectName: op?.subjectName ?? "Member",
          ageYears,
          heightCm: op?.heightCm ?? null,
          educationSummary: op?.educationSummary ?? null,
          occupationSummary: op?.occupationSummary ?? null,
          score: Math.round(c.mutualScore),
          alreadySuggested: suggestedCaseIds.has(c.candidateCaseId),
        };
      }),
    },
    activePlans: activePlans.map((p) => ({
      id: p.id,
      name: p.name,
      pricePaise: p.pricePaise,
    })),
  };
}
