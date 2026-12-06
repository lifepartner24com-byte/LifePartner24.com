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
  memberSessions,
  notificationTemplates,
  partnerPreferences,
  paymentLedgerEntries,
  photos,
  plans,
  privacyRequests,
  profileBiodata,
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
import { enqueueNotificationInTx } from "./notifications";
import { assertStaffPermission, resolveStaffScope } from "./permissions";
import {
  ConflictError,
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

  const canViewFullProfile = resolveStaffScope(principal, "P06") === "all";
  const canRevealPhone = resolveStaffScope(principal, "P07") === "all";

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
      previewUrl: `${signFileAccessUrl(p.id, principal.sessionId, "thumb", 300, now).url}&actor=admin`,
    })),
    pendingDocuments: pendingDocuments.map((d) => ({
      ...d,
      page1Url: `${signFileAccessUrl(d.id, principal.sessionId, "page_1", 300, now).url}&actor=admin`,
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
}

export function getAdminDashboardMetrics(
  principal: StaffPrincipal,
  options: { now?: number; db?: AppDb } = {},
): AdminDashboardMetrics {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

  const totalUsers = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(accounts)
      .where(isNull(accounts.deletedAt))
      .get()?.c ?? 0,
  );
  const activeUsers = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(accounts)
      .where(and(isNull(accounts.deletedAt), eq(accounts.status, "active")))
      .get()?.c ?? 0,
  );
  const newRegistrations7d = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(accounts)
      .where(and(isNull(accounts.deletedAt), sql`${accounts.createdAt} >= ${sevenDaysAgo}`))
      .get()?.c ?? 0,
  );
  const totalProfiles = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(profiles)
      .where(isNull(profiles.deletedAt))
      .get()?.c ?? 0,
  );
  const pendingProfileApprovals = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(cases)
      .where(
        inArray(cases.state, [
          "Submitted",
          "DeskCallPending",
          "Called",
          "ConsentVerified",
          "PaymentPending",
          "PaymentConfirmed",
          "Stage2Received",
          "UnderReview",
        ]),
      )
      .get()?.c ?? 0,
  );
  const approvedProfiles = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(cases)
      .where(
        inArray(cases.state, [
          "Approved",
          "Stage2Open",
          "Active",
          "MatchSuggested",
          "MemberInterested",
          "CounterpartyFlagged",
          "BothConsented",
          "MeetingScheduled",
        ]),
      )
      .get()?.c ?? 0,
  );
  const rejectedProfiles = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(cases)
      .where(and(eq(cases.state, "Closed"), eq(cases.closedOutcome, "Rejected")))
      .get()?.c ?? 0,
  );
  const openEventEnquiries = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(eventEnquiries)
      .where(eq(eventEnquiries.status, "new"))
      .get()?.c ?? 0,
  );
  const openContactMessages = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(contactMessages)
      .where(eq(contactMessages.status, "new"))
      .get()?.c ?? 0,
  );
  const pendingPhotoModeration = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(photos)
      .where(and(eq(photos.moderationStatus, "pending"), isNull(photos.deletedAt)))
      .get()?.c ?? 0,
  );
  const pendingPrivacyRequests = Number(
    db
      .select({ c: sql<number>`count(*)` })
      .from(privacyRequests)
      .where(inArray(privacyRequests.status, ["requested", "in_progress"]))
      .get()?.c ?? 0,
  );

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
  };
}

export interface AdminUserProfileItem {
  accountId: string;
  fullName: string;
  email: string | null;
  phoneMasked: string;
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
}

export function listAdminUsersAndProfiles(
  principal: StaffPrincipal,
  options: {
    search?: string;
    accountStatus?: "all" | "active" | "suspended";
    approvalFilter?: "all" | "pending" | "approved" | "rejected" | "no_profile";
    page?: number;
    pageSize?: number;
    now?: number;
    db?: AppDb;
  } = {},
): {
  items: AdminUserProfileItem[];
  total: number;
  page: number;
  pageSize: number;
} {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, options.pageSize ?? 15));

  const rows = db
    .select({
      accountId: accounts.id,
      fullName: accounts.fullName,
      emailEnc: accounts.emailEnc,
      phoneLast4: accounts.phoneLast4,
      accountStatus: accounts.status,
      accountCreatedAt: accounts.createdAt,
      lastLoginAt: accounts.lastLoginAt,
      profileId: profiles.id,
      subjectName: profiles.subjectName,
      gender: profiles.gender,
      relationship: profiles.relationship,
      educationSummary: profiles.educationSummary,
      occupationSummary: profiles.occupationSummary,
      showcasePublic: profiles.showcasePublic,
      isMatchable: profiles.isMatchable,
      caseId: cases.id,
      refCode: cases.refCode,
      caseState: cases.state,
      closedOutcome: cases.closedOutcome,
      caseVersion: cases.version,
      photoCount: sql<number>`CASE WHEN ${profiles.id} IS NULL THEN 0 ELSE (SELECT count(*) FROM photos ph WHERE ph.profile_id = ${profiles.id} AND ph.deleted_at IS NULL) END`,
      approvedPhotoCount: sql<number>`CASE WHEN ${profiles.id} IS NULL THEN 0 ELSE (SELECT count(*) FROM photos ph WHERE ph.profile_id = ${profiles.id} AND ph.moderation_status = 'approved' AND ph.deleted_at IS NULL) END`,
      primaryPhotoId: sql<string | null>`CASE WHEN ${profiles.id} IS NULL THEN NULL ELSE (SELECT ph.id FROM photos ph WHERE ph.profile_id = ${profiles.id} AND ph.deleted_at IS NULL ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1) END`,
    })
    .from(accounts)
    .leftJoin(profiles, and(eq(profiles.accountId, accounts.id), isNull(profiles.deletedAt)))
    .leftJoin(cases, eq(cases.id, profiles.currentCaseId))
    .where(isNull(accounts.deletedAt))
    .orderBy(desc(accounts.createdAt))
    .all();

  const searchQ = (options.search ?? "").trim().toLowerCase();
  const statusFilter = options.accountStatus ?? "all";
  const approvalFilter = options.approvalFilter ?? "all";

  const hydrated: AdminUserProfileItem[] = rows.map((r) => {
    const email = r.emailEnc ? decryptField("accounts", "email_enc", r.accountId, r.emailEnc) : null;
    return {
      accountId: r.accountId,
      fullName: r.fullName,
      email,
      phoneMasked: `•••• ${r.phoneLast4}`,
      accountStatus: r.accountStatus,
      accountCreatedAt: r.accountCreatedAt,
      lastLoginAt: r.lastLoginAt,
      profileId: r.profileId,
      subjectName: r.subjectName,
      gender: r.gender,
      relationship: r.relationship,
      educationSummary: r.educationSummary,
      occupationSummary: r.occupationSummary,
      showcasePublic: Boolean(r.showcasePublic),
      isMatchable: Boolean(r.isMatchable),
      caseId: r.caseId,
      refCode: r.refCode,
      caseState: r.caseState,
      closedOutcome: r.closedOutcome,
      caseVersion: r.caseVersion,
      photoCount: Number(r.photoCount ?? 0),
      approvedPhotoCount: Number(r.approvedPhotoCount ?? 0),
      primaryPhotoPreviewUrl: r.primaryPhotoId
        ? `${signFileAccessUrl(r.primaryPhotoId, principal.sessionId, "thumb", 300, now).url}&actor=admin`
        : null,
    };
  });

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

export function adminSetUserAccountStatus(
  principal: StaffPrincipal,
  input: {
    accountId: string;
    status: "active" | "suspended";
    now?: number;
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  const existing = db
    .select({ id: accounts.id, status: accounts.status })
    .from(accounts)
    .where(and(eq(accounts.id, input.accountId), isNull(accounts.deletedAt)))
    .get();
  if (!existing) throw new NotFoundError("User account not found");

  db.transaction((tx) => {
    tx.update(accounts)
      .set({ status: input.status, updatedAt: now })
      .where(eq(accounts.id, input.accountId))
      .run();

    if (input.status === "suspended") {
      tx.update(memberSessions)
        .set({ revokedAt: now, revokedReason: "admin_suspended" })
        .where(and(eq(memberSessions.accountId, input.accountId), isNull(memberSessions.revokedAt)))
        .run();
    }

    writeAuditInTx(principal, tx, {
      action: `admin.user_${input.status}`,
      entityType: "account",
      entityId: input.accountId,
      outcome: "success",
    });
  });
}

export function adminUpdatePermittedProfileInfo(
  principal: StaffPrincipal,
  input: {
    profileId: string;
    educationSummary?: string | null;
    occupationSummary?: string | null;
    showcasePublic?: boolean;
    now?: number;
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  const prof = db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, input.profileId), isNull(profiles.deletedAt)))
    .get();
  if (!prof) throw new NotFoundError("Profile not found");

  db.transaction((tx) => {
    tx.update(profiles)
      .set({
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
      })
      .where(eq(profiles.id, input.profileId))
      .run();

    writeAuditInTx(principal, tx, {
      action: "admin.profile_permitted_edit",
      entityType: "profile",
      entityId: input.profileId,
      caseId: prof.currentCaseId,
      outcome: "success",
    });
  });
}

export function adminReviewProfileDecision(
  principal: StaffPrincipal,
  input: {
    caseId: string;
    decision: "approve" | "reject";
    reason?: string | null;
    now?: number;
    db?: AppDb;
  },
): { state: string; version: number } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  assertStaffPermission(principal, "P03");

  return db.transaction((tx) => {
    const caseRow = tx.select().from(cases).where(eq(cases.id, input.caseId)).get();
    if (!caseRow) throw new NotFoundError("Case not found");

    if (caseRow.state === "Closed") {
      throw new ConflictError("Closed cases cannot be modified");
    }

    const nextVersion = caseRow.version + 1;

    if (input.decision === "reject") {
      const reason = input.reason?.trim() || "Rejected by administrator";
      tx.update(cases)
        .set({
          state: "Closed",
          closedOutcome: "Rejected",
          closedReasonCode: reason.slice(0, 64),
          closedAt: now,
          version: nextVersion,
          updatedAt: now,
        })
        .where(eq(cases.id, caseRow.id))
        .run();

      tx.update(profiles)
        .set({ isMatchable: 0, showcasePublic: 0, updatedAt: now })
        .where(eq(profiles.id, caseRow.profileId))
        .run();

      tx.insert(caseTransitions)
        .values({
          id: generateId(),
          caseId: caseRow.id,
          transitionId: "T35",
          fromState: caseRow.state,
          toState: "Closed",
          closedOutcome: "Rejected",
          actorType: "staff",
          actorId: principal.staffId,
          reasonCode: "admin_rejected",
          requestId: principal.requestId,
          createdAt: now,
        })
        .run();

      enqueueNotificationInTx(principal, tx, {
        accountId: caseRow.accountId,
        templateKey: "case_closed",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });

      writeAuditInTx(principal, tx, {
        action: "admin.profile_rejected",
        entityType: "case",
        entityId: caseRow.id,
        caseId: caseRow.id,
        outcome: "success",
      });

      return { state: "Closed", version: nextVersion };
    }

    const isStage2Done =
      caseRow.state === "Stage2Received" || caseRow.state === "UnderReview";
    const targetState = isStage2Done ? "Active" : "Stage2Open";
    const transitionId = isStage2Done ? "T20" : "T16";

    tx.update(cases)
      .set({
        state: targetState,
        stage2OpenedAt: !isStage2Done ? now : caseRow.stage2OpenedAt,
        activatedAt: isStage2Done ? now : caseRow.activatedAt,
        membershipExpiresAt: isStage2Done
          ? now + 180 * 24 * 60 * 60 * 1000
          : caseRow.membershipExpiresAt,
        version: nextVersion,
        updatedAt: now,
      })
      .where(eq(cases.id, caseRow.id))
      .run();

    tx.update(profiles)
      .set({
        isMatchable: isStage2Done ? 1 : 0,
        activatedAt: isStage2Done ? now : undefined,
        updatedAt: now,
      })
      .where(eq(profiles.id, caseRow.profileId))
      .run();

    tx.insert(caseTransitions)
      .values({
        id: generateId(),
        caseId: caseRow.id,
        transitionId,
        fromState: caseRow.state,
        toState: targetState,
        actorType: "staff",
        actorId: principal.staffId,
        reasonCode: "admin_approved",
        requestId: principal.requestId,
        createdAt: now,
      })
      .run();

    enqueueNotificationInTx(principal, tx, {
      accountId: caseRow.accountId,
      templateKey: isStage2Done ? "profile_active" : "stage2_open",
      channel: "in_app",
      vars: { ref: caseRow.refCode },
      now,
    });

    writeAuditInTx(principal, tx, {
      action: isStage2Done ? "admin.profile_activated" : "admin.profile_approved_stage2",
      entityType: "case",
      entityId: caseRow.id,
      caseId: caseRow.id,
      outcome: "success",
    });

    return { state: targetState, version: nextVersion };
  });
}

export function adminGetBiodataDetail(
  principal: StaffPrincipal,
  profileId: string,
  options: { now?: number; db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  assertStaffPermission(principal, "P06");

  const profile = db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, profileId), isNull(profiles.deletedAt)))
    .get();
  if (!profile) throw new NotFoundError("Profile not found");

  const acct = db
    .select()
    .from(accounts)
    .where(eq(accounts.id, profile.accountId))
    .get();
  const bio = db
    .select()
    .from(profileBiodata)
    .where(eq(profileBiodata.profileId, profileId))
    .get();
  const pref = db
    .select()
    .from(partnerPreferences)
    .where(eq(partnerPreferences.profileId, profileId))
    .get();
  const photoRows = db
    .select()
    .from(photos)
    .where(and(eq(photos.profileId, profileId), isNull(photos.deletedAt)))
    .all();

  const decryptOpt = (col: string, buf: Buffer | null | undefined) =>
    buf ? decryptField("profile_biodata", col, profileId, buf) : null;

  writeAuditInTx(principal, db, {
    action: "admin.biodata_viewed",
    entityType: "profile",
    entityId: profileId,
    caseId: profile.currentCaseId,
    outcome: "success",
  });

  return {
    profile: {
      id: profile.id,
      subjectName: profile.subjectName,
      gender: profile.gender,
      relationship: profile.relationship,
      dobIso: decryptField("profiles", "dob_enc", profile.id, profile.dobEnc),
      maritalStatus: profile.maritalStatus,
      heightCm: profile.heightCm,
      diet: profile.diet,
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
            ? decryptField("accounts", "email_enc", acct.id, acct.emailEnc)
            : null,
          phone: decryptField("accounts", "phone_enc", acct.id, acct.phoneEnc),
          status: acct.status,
        }
      : null,
    biodata: bio
      ? {
          fullName: bio.fullName,
          designation: bio.designation,
          employer: bio.employer,
          institution: bio.institution,
          annualIncome: decryptOpt("annual_income_enc", bio.annualIncomeEnc),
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
