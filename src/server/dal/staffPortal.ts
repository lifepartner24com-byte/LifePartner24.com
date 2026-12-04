import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  accounts,
  auditLog,
  callLogs,
  cases,
  caseTransitions,
  consentRecords,
  contactMessages,
  contentPages,
  documents,
  duplicateFlags,
  eventEnquiries,
  faqItems,
  intakeDrafts,
  introductions,
  lookupItems,
  meetings,
  notificationTemplates,
  paymentLedgerEntries,
  photos,
  plans,
  privacyRequests,
  profiles,
  refunds,
  retentionRuns,
  riskFlags,
  roles,
  settings,
  staffAlerts,
  staffUserRoles,
  staffUsers,
  successStories,
} from "@/server/db/schema";
import { sharedCache } from "@/server/services/cache";
import { signFileAccessUrl } from "@/server/services/uploadPipeline";
import { decryptField, encryptField, generateId } from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { assertStaffPermission, resolveStaffScope } from "./permissions";
import {
  NotFoundError,
  ValidationError,
  type StaffPrincipal,
} from "./types";

export type StaffQueueTab = "new" | "callbacks" | "my_cases" | "stage2_review";

export function getStaffQueueOverview(
  principal: StaffPrincipal,
  input: { tab?: StaffQueueTab; limit?: number; now?: number; db?: AppDb } = {},
) {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const limit = Math.min(Math.max(input.limit ?? 30, 1), 100);
  const tab = input.tab ?? "new";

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

  let items;
  if (tab === "new") {
    items = db
      .select({
        caseId: cases.id,
        refCode: cases.refCode,
        state: cases.state,
        callAttempts: cases.callAttempts,
        nextCallbackAt: cases.nextCallbackAt,
        slaDueAt: cases.slaDueAt,
        createdAt: cases.createdAt,
        assignedDeskId: cases.assignedDeskId,
        assignedMatchmakerId: cases.assignedMatchmakerId,
        profileId: profiles.id,
        subjectName: profiles.subjectName,
        relationship: profiles.relationship,
        gender: profiles.gender,
        phoneLast4: accounts.phoneLast4,
        lastCallOutcome: sql<string | null>`(SELECT cl.outcome FROM call_logs cl WHERE cl.case_id = ${cases.id} ORDER BY cl.started_at DESC LIMIT 1)`,
        hasListingConsent: sql<number>`COALESCE((SELECT cr.status FROM consent_records cr WHERE cr.profile_id = ${profiles.id} AND cr.consent_type = 'listing' AND cr.scope_ref = '' ORDER BY cr.created_at DESC LIMIT 1) = 'granted', 0)`,
      })
      .from(cases)
      .innerJoin(profiles, eq(cases.profileId, profiles.id))
      .innerJoin(accounts, eq(cases.accountId, accounts.id))
      .where(
        and(
          inArray(cases.state, ["Submitted", "DeskCallPending"]),
          isNull(cases.assignedDeskId),
        ),
      )
      .orderBy(asc(cases.createdAt), asc(cases.id))
      .limit(limit)
      .all();
  } else if (tab === "callbacks") {
    items = db
      .select({
        caseId: cases.id,
        refCode: cases.refCode,
        state: cases.state,
        callAttempts: cases.callAttempts,
        nextCallbackAt: cases.nextCallbackAt,
        slaDueAt: cases.slaDueAt,
        createdAt: cases.createdAt,
        assignedDeskId: cases.assignedDeskId,
        assignedMatchmakerId: cases.assignedMatchmakerId,
        profileId: profiles.id,
        subjectName: profiles.subjectName,
        relationship: profiles.relationship,
        gender: profiles.gender,
        phoneLast4: accounts.phoneLast4,
        lastCallOutcome: sql<string | null>`(SELECT cl.outcome FROM call_logs cl WHERE cl.case_id = ${cases.id} ORDER BY cl.started_at DESC LIMIT 1)`,
        hasListingConsent: sql<number>`COALESCE((SELECT cr.status FROM consent_records cr WHERE cr.profile_id = ${profiles.id} AND cr.consent_type = 'listing' AND cr.scope_ref = '' ORDER BY cr.created_at DESC LIMIT 1) = 'granted', 0)`,
      })
      .from(cases)
      .innerJoin(profiles, eq(cases.profileId, profiles.id))
      .innerJoin(accounts, eq(cases.accountId, accounts.id))
      .where(
        and(
          inArray(cases.state, ["DeskCallPending", "Called"]),
          sql`${cases.nextCallbackAt} IS NOT NULL`,
          isAllScope ? sql`1 = 1` : eq(cases.assignedDeskId, principal.staffId),
        ),
      )
      .orderBy(asc(cases.nextCallbackAt), asc(cases.id))
      .limit(limit)
      .all();
  } else if (tab === "stage2_review") {
    items = db
      .select({
        caseId: cases.id,
        refCode: cases.refCode,
        state: cases.state,
        callAttempts: cases.callAttempts,
        nextCallbackAt: cases.nextCallbackAt,
        slaDueAt: cases.slaDueAt,
        createdAt: cases.createdAt,
        assignedDeskId: cases.assignedDeskId,
        assignedMatchmakerId: cases.assignedMatchmakerId,
        profileId: profiles.id,
        subjectName: profiles.subjectName,
        relationship: profiles.relationship,
        gender: profiles.gender,
        phoneLast4: accounts.phoneLast4,
        lastCallOutcome: sql<string | null>`(SELECT cl.outcome FROM call_logs cl WHERE cl.case_id = ${cases.id} ORDER BY cl.started_at DESC LIMIT 1)`,
        hasListingConsent: sql<number>`COALESCE((SELECT cr.status FROM consent_records cr WHERE cr.profile_id = ${profiles.id} AND cr.consent_type = 'listing' AND cr.scope_ref = '' ORDER BY cr.created_at DESC LIMIT 1) = 'granted', 0)`,
      })
      .from(cases)
      .innerJoin(profiles, eq(cases.profileId, profiles.id))
      .innerJoin(accounts, eq(cases.accountId, accounts.id))
      .where(
        and(
          inArray(cases.state, ["Stage2Received", "UnderReview"]),
          isAllScope ? sql`1 = 1` : eq(cases.assignedMatchmakerId, principal.staffId),
        ),
      )
      .orderBy(asc(cases.updatedAt), asc(cases.id))
      .limit(limit)
      .all();
  } else {
    items = db
      .select({
        caseId: cases.id,
        refCode: cases.refCode,
        state: cases.state,
        callAttempts: cases.callAttempts,
        nextCallbackAt: cases.nextCallbackAt,
        slaDueAt: cases.slaDueAt,
        createdAt: cases.createdAt,
        assignedDeskId: cases.assignedDeskId,
        assignedMatchmakerId: cases.assignedMatchmakerId,
        profileId: profiles.id,
        subjectName: profiles.subjectName,
        relationship: profiles.relationship,
        gender: profiles.gender,
        phoneLast4: accounts.phoneLast4,
        lastCallOutcome: sql<string | null>`(SELECT cl.outcome FROM call_logs cl WHERE cl.case_id = ${cases.id} ORDER BY cl.started_at DESC LIMIT 1)`,
        hasListingConsent: sql<number>`COALESCE((SELECT cr.status FROM consent_records cr WHERE cr.profile_id = ${profiles.id} AND cr.consent_type = 'listing' AND cr.scope_ref = '' ORDER BY cr.created_at DESC LIMIT 1) = 'granted', 0)`,
      })
      .from(cases)
      .innerJoin(profiles, eq(cases.profileId, profiles.id))
      .innerJoin(accounts, eq(cases.accountId, accounts.id))
      .where(
        and(
          sql`${cases.state} <> 'Closed'`,
          or(
            eq(cases.assignedDeskId, principal.staffId),
            eq(cases.assignedMatchmakerId, principal.staffId),
            isAllScope ? sql`1 = 1` : sql`0 = 1`,
          ),
        ),
      )
      .orderBy(desc(cases.updatedAt), asc(cases.id))
      .limit(limit)
      .all();
  }

  const openAlertRow = db
    .select({ count: sql<number>`count(*)` })
    .from(staffAlerts)
    .where(isNull(staffAlerts.acknowledgedAt))
    .get();

  return {
    tab,
    openAlertsCount: Number(openAlertRow?.count ?? 0),
    items: items.map((item) => ({
      ...item,
      isOverdueCallback:
        item.nextCallbackAt !== null && item.nextCallbackAt <= now,
      isSlaBreached: item.slaDueAt !== null && item.slaDueAt <= now,
      hasListingConsent: Boolean(item.hasListingConsent),
    })),
  };
}

/**
 * Staff case workspace (<= 6 SQL queries, respects P04, P06, P07 boundaries strictly).
 */
export function getStaffCaseWorkspace(
  principal: StaffPrincipal,
  caseId: string,
  options: { db?: AppDb; now?: number } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();

  // Query 1: Case + Profile + Account summary
  const mainRow = db
    .select({
      caseRow: cases,
      profile: profiles,
      phoneLast4: accounts.phoneLast4,
    })
    .from(cases)
    .innerJoin(profiles, eq(cases.profileId, profiles.id))
    .innerJoin(accounts, eq(cases.accountId, accounts.id))
    .where(eq(cases.id, caseId))
    .get();

  if (!mainRow) throw new NotFoundError("Case not found");

  assertStaffPermission(principal, "P04", {
    assignedDeskId: mainRow.caseRow.assignedDeskId,
    assignedMatchmakerId: mainRow.caseRow.assignedMatchmakerId,
  });

  // Query 2: Transitions
  const transitions = db
    .select()
    .from(caseTransitions)
    .where(eq(caseTransitions.caseId, caseId))
    .orderBy(desc(caseTransitions.createdAt))
    .limit(30)
    .all();

  // Query 3: Call logs
  const calls = db
    .select({
      id: callLogs.id,
      staffUserId: callLogs.staffUserId,
      calledDifferentNumber: callLogs.calledDifferentNumber,
      outcome: callLogs.outcome,
      notesEnc: callLogs.notesEnc,
      startedAt: callLogs.startedAt,
      durationS: callLogs.durationS,
    })
    .from(callLogs)
    .where(eq(callLogs.caseId, caseId))
    .orderBy(desc(callLogs.startedAt))
    .limit(20)
    .all();

  // Query 4: Consents for profile
  const consents = db
    .select({
      id: consentRecords.id,
      consentType: consentRecords.consentType,
      scopeRef: consentRecords.scopeRef,
      status: consentRecords.status,
      givenBy: consentRecords.givenBy,
      method: consentRecords.method,
      calledDifferentNumber: consentRecords.calledDifferentNumber,
      noticeVersion: consentRecords.noticeVersion,
      createdAt: consentRecords.createdAt,
    })
    .from(consentRecords)
    .where(eq(consentRecords.profileId, mainRow.profile.id))
    .orderBy(desc(consentRecords.createdAt))
    .limit(40)
    .all();

  // Query 5: Ledger summary + Active plans
  const ledgerRows = db
    .select({
      id: paymentLedgerEntries.id,
      planId: paymentLedgerEntries.planId,
      amountPaise: paymentLedgerEntries.amountPaise,
      mode: paymentLedgerEntries.mode,
      transactionRef: paymentLedgerEntries.transactionRef,
      receivedOn: paymentLedgerEntries.receivedOn,
      status: paymentLedgerEntries.status,
      receiptNo: paymentLedgerEntries.receiptNo,
      recordedBy: paymentLedgerEntries.recordedBy,
      verifiedBy: paymentLedgerEntries.verifiedBy,
    })
    .from(paymentLedgerEntries)
    .where(eq(paymentLedgerEntries.caseId, caseId))
    .orderBy(desc(paymentLedgerEntries.recordedAt))
    .all();

  // Query 6: Available active plans (for T11 plan selection)
  const activePlans = db
    .select({
      id: plans.id,
      key: plans.key,
      name: plans.name,
      pricePaise: plans.pricePaise,
      validityDays: plans.validityDays,
    })
    .from(plans)
    .where(eq(plans.active, 1))
    .orderBy(asc(plans.sortOrder))
    .all();

  const canViewFullProfile =
    resolveStaffScope(principal, "P06") === "all" ||
    (resolveStaffScope(principal, "P06") === "assigned" &&
      mainRow.caseRow.assignedMatchmakerId === principal.staffId);
  const canRevealPhone =
    resolveStaffScope(principal, "P07") === "all" ||
    (resolveStaffScope(principal, "P07") === "assigned" &&
      mainRow.caseRow.assignedDeskId === principal.staffId);

  return {
    caseInfo: mainRow.caseRow,
    profileSummary: {
      id: mainRow.profile.id,
      subjectName: mainRow.profile.subjectName,
      relationship: mainRow.profile.relationship,
      gender: mainRow.profile.gender,
      maritalStatus: mainRow.profile.maritalStatus,
      educationSummary: mainRow.profile.educationSummary,
      occupationSummary: mainRow.profile.occupationSummary,
      phoneLast4: mainRow.phoneLast4,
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
      notes: c.notesEnc ? decryptField("call_logs", "notes_enc", c.id, c.notesEnc) : null,
      startedAt: c.startedAt,
      durationS: c.durationS,
    })),
    consents,
    ledgerEntries: ledgerRows,
    activePlans,
    watermark: `${principal.displayName} · ${new Date(now).toISOString()}`,
  };
}

export function listModerationAndFlagsQueue(
  principal: StaffPrincipal,
  options: { db?: AppDb; now?: number } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P23");

  // Query 1: Pending photos
  const pendingPhotos = db
    .select({
      id: photos.id,
      profileId: photos.profileId,
      subjectName: profiles.subjectName,
      caseId: profiles.currentCaseId,
      mime: photos.mime,
      width: photos.width,
      height: photos.height,
      createdAt: photos.createdAt,
    })
    .from(photos)
    .innerJoin(profiles, eq(photos.profileId, profiles.id))
    .where(and(eq(photos.moderationStatus, "pending"), isNull(photos.deletedAt)))
    .orderBy(asc(photos.createdAt))
    .limit(50)
    .all();

  // Query 2: Pending documents
  const pendingDocuments = db
    .select({
      id: documents.id,
      profileId: documents.profileId,
      subjectName: profiles.subjectName,
      caseId: profiles.currentCaseId,
      kind: documents.kind,
      pageCount: documents.pageCount,
      avStatus: documents.avStatus,
      createdAt: documents.createdAt,
    })
    .from(documents)
    .innerJoin(profiles, eq(documents.profileId, profiles.id))
    .where(and(eq(documents.moderationStatus, "pending"), isNull(documents.deletedAt)))
    .orderBy(asc(documents.createdAt))
    .limit(50)
    .all();

  // Query 3: Open duplicate & risk flags
  const openDuplicates = db
    .select()
    .from(duplicateFlags)
    .where(eq(duplicateFlags.status, "open"))
    .orderBy(desc(duplicateFlags.createdAt))
    .limit(40)
    .all();

  const openRisks = db
    .select()
    .from(riskFlags)
    .where(eq(riskFlags.status, "open"))
    .orderBy(desc(riskFlags.createdAt))
    .limit(40)
    .all();

  return {
    pendingPhotos: pendingPhotos.map((p) => ({
      ...p,
      previewUrl: signFileAccessUrl(p.id, principal.sessionId, "thumb", 300, now).url,
    })),
    pendingDocuments: pendingDocuments.map((d) => ({
      ...d,
      page1Url: signFileAccessUrl(d.id, principal.sessionId, "page_1", 300, now).url,
    })),
    openDuplicates,
    openRisks,
  };
}

export function resolveFlagStatus(
  principal: StaffPrincipal,
  input: {
    kind: "duplicate" | "risk";
    flagId: string;
    status: "dismissed" | "confirmed" | "resolved";
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  assertStaffPermission(principal, "P23");

  db.transaction((tx) => {
    if (input.kind === "duplicate") {
      if (input.status === "resolved") {
        throw new ValidationError("Duplicate flag supports dismissed or confirmed");
      }
      tx.update(duplicateFlags)
        .set({ status: input.status, reviewedBy: principal.staffId })
        .where(eq(duplicateFlags.id, input.flagId))
        .run();
    } else {
      tx.update(riskFlags)
        .set({ status: input.status, reviewedBy: principal.staffId })
        .where(eq(riskFlags.id, input.flagId))
        .run();
    }
    writeAuditInTx(principal, tx, {
      action: `flag.${input.kind}.${input.status}`,
      entityType: `${input.kind}_flag`,
      entityId: input.flagId,
      outcome: "success",
    });
  });
}

export function listStaffLedgerEntries(
  principal: StaffPrincipal,
  options: { status?: string; db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  assertStaffPermission(principal, "P16");

  // Query 1: Ledger entries JOIN cases & plans
  const entries = db
    .select({
      id: paymentLedgerEntries.id,
      caseId: paymentLedgerEntries.caseId,
      refCode: cases.refCode,
      planId: paymentLedgerEntries.planId,
      planName: plans.name,
      amountPaise: paymentLedgerEntries.amountPaise,
      mode: paymentLedgerEntries.mode,
      transactionRef: paymentLedgerEntries.transactionRef,
      receivedOn: paymentLedgerEntries.receivedOn,
      status: paymentLedgerEntries.status,
      recordedBy: paymentLedgerEntries.recordedBy,
      recordedAt: paymentLedgerEntries.recordedAt,
      verifiedBy: paymentLedgerEntries.verifiedBy,
      verifiedAt: paymentLedgerEntries.verifiedAt,
      receiptNo: paymentLedgerEntries.receiptNo,
      notes: paymentLedgerEntries.notes,
      voidReason: paymentLedgerEntries.voidReason,
      voidedBy: paymentLedgerEntries.voidedBy,
      voidVerifiedBy: paymentLedgerEntries.voidVerifiedBy,
    })
    .from(paymentLedgerEntries)
    .innerJoin(cases, eq(paymentLedgerEntries.caseId, cases.id))
    .innerJoin(plans, eq(paymentLedgerEntries.planId, plans.id))
    .where(options.status ? eq(paymentLedgerEntries.status, options.status) : sql`1 = 1`)
    .orderBy(desc(paymentLedgerEntries.recordedAt))
    .limit(100)
    .all();

  // Query 2: Refunds
  const refundRows = db
    .select()
    .from(refunds)
    .orderBy(desc(refunds.recordedAt))
    .limit(100)
    .all();

  // Query 3: Active cases (PaymentPending or ConsentVerified/Called) & plans for recording form
  const selectableCases = db
    .select({
      id: cases.id,
      refCode: cases.refCode,
      state: cases.state,
      planId: cases.planId,
    })
    .from(cases)
    .where(inArray(cases.state, ["PaymentPending", "ConsentVerified"]))
    .limit(100)
    .all();

  const activePlans = db
    .select({ id: plans.id, key: plans.key, name: plans.name, pricePaise: plans.pricePaise })
    .from(plans)
    .where(eq(plans.active, 1))
    .all();

  return {
    entries,
    refunds: refundRows,
    selectableCases,
    activePlans,
    currentStaffId: principal.staffId,
    todayIstDate: new Date(Date.now() + 5.5 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10),
  };
}

export function listStaffIntroductionsQueue(
  principal: StaffPrincipal,
  options: { db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  assertStaffPermission(principal, "P27");

  const scope = resolveStaffScope(principal, "P27");
  const isAll = scope === "all";

  const rows = db
    .select({
      id: introductions.id,
      suggestionId: introductions.suggestionId,
      aProfileId: introductions.aProfileId,
      bProfileId: introductions.bProfileId,
      aCaseId: introductions.aCaseId,
      bCaseId: introductions.bCaseId,
      state: introductions.state,
      aConsentId: introductions.aConsentId,
      bConsentId: introductions.bConsentId,
      detailsSharedAt: introductions.detailsSharedAt,
      closeReason: introductions.closeReason,
      updatedAt: introductions.updatedAt,
    })
    .from(introductions)
    .where(inArray(introductions.state, ["flagged", "b_contacted", "consented", "shared", "meeting"]))
    .orderBy(desc(introductions.updatedAt))
    .limit(80)
    .all();

  if (isAll) return rows;
  const visibleIds = new Set(
    db
      .select({ id: cases.id })
      .from(cases)
      .where(
        or(
          eq(cases.assignedDeskId, principal.staffId),
          eq(cases.assignedMatchmakerId, principal.staffId),
        ),
      )
      .all()
      .map((c) => c.id),
  );
  return rows.filter((r) => visibleIds.has(r.aCaseId) || visibleIds.has(r.bCaseId));
}

export function listStaffMeetingsQueue(
  principal: StaffPrincipal,
  options: { db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  assertStaffPermission(principal, "P29");

  const rows = db
    .select()
    .from(meetings)
    .orderBy(asc(meetings.scheduledAt))
    .limit(100)
    .all();

  return rows.map((m) => ({
    id: m.id,
    introductionId: m.introductionId,
    scheduledAt: m.scheduledAt,
    mode: m.mode,
    locationNote: m.locationNoteEnc
      ? decryptField("meetings", "location_note_enc", m.id, m.locationNoteEnc)
      : null,
    status: m.status,
    aOutcome: m.aOutcome,
    bOutcome: m.bOutcome,
    outcomeNotes: m.outcomeNotesEnc
      ? decryptField("meetings", "outcome_notes_enc", m.id, m.outcomeNotesEnc)
      : null,
    followUpAt: m.followUpAt,
  }));
}

export function listStaffEnquiries(
  principal: StaffPrincipal,
  options: { db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  assertStaffPermission(principal, "P32");

  const rows = db
    .select()
    .from(eventEnquiries)
    .orderBy(desc(eventEnquiries.createdAt))
    .limit(100)
    .all();

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: decryptField("event_enquiries", "phone_enc", r.id, r.phoneEnc),
    email: r.emailEnc ? decryptField("event_enquiries", "email_enc", r.id, r.emailEnc) : null,
    eventType: r.eventType,
    eventDate: r.eventDate,
    city: r.city,
    message: decryptField("event_enquiries", "message_enc", r.id, r.messageEnc),
    status: r.status,
    notes: r.notesEnc ? decryptField("event_enquiries", "notes_enc", r.id, r.notesEnc) : null,
    createdAt: r.createdAt,
  }));
}

export function updateStaffEnquiry(
  principal: StaffPrincipal,
  enquiryId: string,
  input: {
    status: "new" | "contacted" | "quoted" | "won" | "lost" | "closed";
    notes?: string | null;
    now?: number;
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P32");

  db.transaction((tx) => {
    tx.update(eventEnquiries)
      .set({
        status: input.status,
        assignedTo: principal.staffId,
        notesEnc: input.notes?.trim()
          ? encryptField("event_enquiries", "notes_enc", enquiryId, input.notes.trim())
          : undefined,
        updatedAt: now,
      })
      .where(eq(eventEnquiries.id, enquiryId))
      .run();

    writeAuditInTx(principal, tx, {
      action: "event_enquiry.update",
      entityType: "event_enquiry",
      entityId: enquiryId,
      outcome: "success",
      metadata: { status: input.status },
    });
  });
}

export function listStaffContactMessages(
  principal: StaffPrincipal,
  options: { db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  assertStaffPermission(principal, "P33");

  const rows = db
    .select()
    .from(contactMessages)
    .orderBy(desc(contactMessages.createdAt))
    .limit(100)
    .all();

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: decryptField("contact_messages", "phone_enc", r.id, r.phoneEnc),
    email: r.emailEnc ? decryptField("contact_messages", "email_enc", r.id, r.emailEnc) : null,
    topic: r.topic,
    message: decryptField("contact_messages", "message_enc", r.id, r.messageEnc),
    status: r.status,
    notes: r.notesEnc ? decryptField("contact_messages", "notes_enc", r.id, r.notesEnc) : null,
    createdAt: r.createdAt,
  }));
}

export function updateStaffContactMessage(
  principal: StaffPrincipal,
  messageId: string,
  input: {
    status: "new" | "contacted" | "quoted" | "won" | "lost" | "closed";
    notes?: string | null;
    now?: number;
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P33");

  db.transaction((tx) => {
    tx.update(contactMessages)
      .set({
        status: input.status,
        assignedTo: principal.staffId,
        notesEnc: input.notes?.trim()
          ? encryptField("contact_messages", "notes_enc", messageId, input.notes.trim())
          : undefined,
        updatedAt: now,
      })
      .where(eq(contactMessages.id, messageId))
      .run();

    writeAuditInTx(principal, tx, {
      action: "contact.update",
      entityType: "contact_message",
      entityId: messageId,
      outcome: "success",
      metadata: { status: input.status },
    });
  });
}

export function getAdminOverview(
  principal: StaffPrincipal,
  options: { db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  assertStaffPermission(principal, "P03");

  const staffRows = db
    .select({
      id: staffUsers.id,
      username: staffUsers.username,
      displayName: staffUsers.displayName,
      status: staffUsers.status,
      workLocation: staffUsers.workLocation,
      lastLoginAt: staffUsers.lastLoginAt,
    })
    .from(staffUsers)
    .orderBy(asc(staffUsers.username))
    .all();

  const roleMap = new Map<string, string[]>();
  const staffRolesRows = db
    .select({
      staffUserId: staffUserRoles.staffUserId,
      roleKey: roles.key,
    })
    .from(staffUserRoles)
    .innerJoin(roles, eq(staffUserRoles.roleId, roles.id))
    .all();
  for (const r of staffRolesRows) {
    const arr = roleMap.get(r.staffUserId) ?? [];
    arr.push(r.roleKey);
    roleMap.set(r.staffUserId, arr);
  }

  return {
    staff: staffRows.map((s) => ({
      ...s,
      roles: roleMap.get(s.id) ?? [],
    })),
    contentPages: db.select().from(contentPages).all(),
    faqs: db.select().from(faqItems).orderBy(asc(faqItems.sortOrder)).all(),
    stories: db.select().from(successStories).all(),
    plans: db.select().from(plans).orderBy(asc(plans.sortOrder)).all(),
    lookups: db.select().from(lookupItems).orderBy(asc(lookupItems.listKey), asc(lookupItems.rank)).all(),
    templates: db.select().from(notificationTemplates).all(),
    settings: db.select().from(settings).all(),
    privacyRequests: db
      .select()
      .from(privacyRequests)
      .orderBy(desc(privacyRequests.requestedAt))
      .limit(50)
      .all(),
    retentionRuns: db
      .select()
      .from(retentionRuns)
      .orderBy(desc(retentionRuns.startedAt))
      .limit(20)
      .all(),
  };
}

export function adminUpsertContentPage(
  principal: StaffPrincipal,
  input: {
    slug: string;
    locale?: string;
    title: string;
    bodyMd: string;
    status: "draft" | "published";
    now?: number;
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P34");
  const locale = input.locale ?? "en";

  db.transaction((tx) => {
    tx.insert(contentPages)
      .values({
        id: generateId(),
        slug: input.slug,
        locale,
        title: input.title.trim(),
        bodyMd: input.bodyMd,
        status: input.status,
        updatedBy: principal.staffId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [contentPages.slug, contentPages.locale],
        set: {
          title: input.title.trim(),
          bodyMd: input.bodyMd,
          status: input.status,
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "admin.content_page_upsert",
      entityType: "content_page",
      entityId: `${input.slug}:${locale}`,
      outcome: "success",
      metadata: { status: input.status },
    });
  });

  if (!input.db) sharedCache.invalidatePrefix("public:");
}

export function adminUpsertPlan(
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
    db?: AppDb;
  },
): { id: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P35");

  if (input.pricePaise <= 0 || input.validityDays <= 0) {
    throw new ValidationError("Price and validity days must be positive.");
  }

  const id = input.id?.trim() || generateId();
  db.transaction((tx) => {
    tx.insert(plans)
      .values({
        id,
        key: input.key.trim().toLowerCase(),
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
      })
      .onConflictDoUpdate({
        target: plans.key,
        set: {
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
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "admin.plan_upsert",
      entityType: "plan",
      entityId: input.key,
      outcome: "success",
      metadata: { isPublic: input.isPublic, active: input.active },
    });
  });

  if (!input.db) sharedCache.invalidatePrefix("public:");
  return { id };
}

export function adminUpsertSetting(
  principal: StaffPrincipal,
  key: string,
  valueJson: unknown,
  options: { now?: number; db?: AppDb } = {},
): void {
  const db = options.db ?? getDbConnection().db;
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

  db.transaction((tx) => {
    tx.insert(settings)
      .values({
        key,
        value: JSON.stringify(valueJson),
        updatedBy: principal.staffId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: {
          value: JSON.stringify(valueJson),
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "admin.setting_update",
      entityType: "setting",
      entityId: key,
      outcome: "success",
    });
  });
}

export function adminListAuditLogs(
  principal: StaffPrincipal,
  options: { actionFilter?: string; limit?: number; db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  assertStaffPermission(principal, "P38");
  const limit = Math.min(Math.max(options.limit ?? 80, 1), 200);

  return db
    .select({
      id: auditLog.id,
      at: auditLog.at,
      actorType: auditLog.actorType,
      actorId: auditLog.actorId,
      action: auditLog.action,
      entityType: auditLog.entityType,
      entityId: auditLog.entityId,
      caseId: auditLog.caseId,
      outcome: auditLog.outcome,
      afterHours: auditLog.afterHours,
      metadata: auditLog.metadata,
    })
    .from(auditLog)
    .where(options.actionFilter ? eq(auditLog.action, options.actionFilter) : sql`1 = 1`)
    .orderBy(desc(auditLog.id))
    .limit(limit)
    .all();
}

export function adminRunRetentionJob(
  principal: StaffPrincipal,
  input: {
    jobKey: "abandoned_drafts" | "expired_exports";
    mode: "preview" | "execute";
    previewRunId?: string | null;
    confirmText?: string | null;
    now?: number;
    db?: AppDb;
  },
): { runId: string; candidateCount: number; affectedCount: number } {
  const db = input.db ?? getDbConnection().db;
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
    candidateIds = db
      .select({ id: intakeDrafts.id })
      .from(intakeDrafts)
      .where(lte(intakeDrafts.updatedAt, cutoff))
      .all()
      .map((r) => r.id);
  } else {
    candidateIds = db
      .select({ id: privacyRequests.id })
      .from(privacyRequests)
      .where(and(eq(privacyRequests.kind, "export"), lte(privacyRequests.requestedAt, now - 7 * 24 * 60 * 60 * 1000)))
      .all()
      .map((r) => r.id);
  }

  let affectedCount = 0;
  const runId = generateId();

  db.transaction((tx) => {
    if (input.mode === "execute" && candidateIds.length > 0 && input.jobKey === "abandoned_drafts") {
      const res = tx
        .delete(intakeDrafts)
        .where(inArray(intakeDrafts.id, candidateIds))
        .run();
      affectedCount = res.changes;
    }

    tx.insert(retentionRuns)
      .values({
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
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: input.mode === "preview" ? "retention.preview" : "retention.execute",
      entityType: "retention_run",
      entityId: runId,
      outcome: "success",
      metadata: { jobKey: input.jobKey, candidateCount: candidateIds.length, affectedCount },
    });
  });

  return { runId, candidateCount: candidateIds.length, affectedCount };
}

export function adminHandlePrivacyRequest(
  principal: StaffPrincipal,
  requestId: string,
  input: {
    status: "in_progress" | "completed" | "rejected";
    legalHoldReason?: string | null;
    now?: number;
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P42");

  const reqRow = db
    .select()
    .from(privacyRequests)
    .where(eq(privacyRequests.id, requestId))
    .get();
  if (!reqRow) throw new NotFoundError("Privacy request not found");

  // FR-083: Cannot execute hard deletion if open or billed legal hold applies; soft-delete profile only
  db.transaction((tx) => {
    if (
      input.status === "completed" &&
      reqRow.kind === "delete_profile" &&
      reqRow.profileId
    ) {
      tx.update(profiles)
        .set({ deletedAt: now, updatedAt: now, pausedAt: now })
        .where(eq(profiles.id, reqRow.profileId))
        .run();
    }

    tx.update(privacyRequests)
      .set({
        status: input.status,
        legalHoldReason: input.legalHoldReason?.trim() || null,
        completedAt: input.status === "completed" || input.status === "rejected" ? now : null,
        handledBy: principal.staffId,
      })
      .where(eq(privacyRequests.id, requestId))
      .run();

    writeAuditInTx(principal, tx, {
      action: "privacy.request_handled",
      entityType: "privacy_request",
      entityId: requestId,
      outcome: "success",
      metadata: { status: input.status, kind: reqRow.kind },
    });
  });
}

export function adminUpsertFaq(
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
    db?: AppDb;
  },
): { id: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P34");
  const id = input.id?.trim() || generateId();

  db.transaction((tx) => {
    tx.insert(faqItems)
      .values({
        id,
        locale: input.locale ?? "en",
        category: input.category ?? "general",
        question: input.question.trim(),
        answerMd: input.answerMd.trim(),
        sortOrder: input.sortOrder ?? 0,
        published: input.published ? 1 : 0,
        updatedBy: principal.staffId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: faqItems.id,
        set: {
          category: input.category ?? "general",
          question: input.question.trim(),
          answerMd: input.answerMd.trim(),
          sortOrder: input.sortOrder ?? 0,
          published: input.published ? 1 : 0,
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "admin.faq_upsert",
      entityType: "faq_item",
      entityId: id,
      outcome: "success",
    });
  });

  if (!input.db) sharedCache.invalidatePrefix("public:");
  return { id };
}

export function adminUpsertSuccessStory(
  principal: StaffPrincipal,
  input: {
    id?: string;
    locale?: string;
    title: string;
    summaryMd: string;
    consentEvidenceRef: string;
    published: boolean;
    now?: number;
    db?: AppDb;
  },
): { id: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P34");
  if (!input.consentEvidenceRef.trim()) {
    throw new ValidationError("Written consent evidence reference is mandatory before storing a story.");
  }
  const id = input.id?.trim() || generateId();

  db.transaction((tx) => {
    tx.insert(successStories)
      .values({
        id,
        locale: input.locale ?? "en",
        title: input.title.trim(),
        summaryMd: input.summaryMd.trim(),
        consentEvidenceRef: input.consentEvidenceRef.trim(),
        published: input.published ? 1 : 0,
        updatedBy: principal.staffId,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: successStories.id,
        set: {
          title: input.title.trim(),
          summaryMd: input.summaryMd.trim(),
          consentEvidenceRef: input.consentEvidenceRef.trim(),
          published: input.published ? 1 : 0,
          updatedBy: principal.staffId,
          updatedAt: now,
        },
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "admin.story_upsert",
      entityType: "success_story",
      entityId: id,
      outcome: "success",
    });
  });

  if (!input.db) sharedCache.invalidatePrefix("public:");
  return { id };
}

export function adminUpsertLookupItem(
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
    db?: AppDb;
  },
): { id: string } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P36");
  const id = input.id?.trim() || generateId();

  db.transaction((tx) => {
    tx.insert(lookupItems)
      .values({
        id,
        listKey: input.listKey,
        parentId: input.parentId || null,
        labelEn: input.labelEn.trim(),
        labelTe: input.labelTe?.trim() || null,
        labelHi: input.labelHi?.trim() || null,
        rank: input.rank ?? 0,
        active: input.active ? 1 : 0,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: lookupItems.id,
        set: {
          labelEn: input.labelEn.trim(),
          labelTe: input.labelTe?.trim() || null,
          labelHi: input.labelHi?.trim() || null,
          rank: input.rank ?? 0,
          active: input.active ? 1 : 0,
          updatedAt: now,
        },
      })
      .run();

    writeAuditInTx(principal, tx, {
      action: "admin.lookup_upsert",
      entityType: "lookup_item",
      entityId: id,
      outcome: "success",
    });
  });

  if (!input.db) sharedCache.invalidatePrefix("public:");
  return { id };
}
