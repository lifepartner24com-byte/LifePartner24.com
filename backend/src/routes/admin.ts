import { Router } from "express";
import { z } from "zod";
import {
  clearSessionCookie,
  getStaffCookieName,
  parseSessionCookie,
  setSessionCookie,
} from "@/auth/cookies";
import { applyHeaders, handleApiError, NO_STORE_HEADERS } from "@/auth/http";
import {
  buildAnonymousPrincipal,
  getAllowedOrigins,
  requireStaffPrincipal,
} from "@/auth/principals";
import { getEnv } from "@/config/env";
import {
  adminGetBiodataDetail,
  adminGetUserWorkspace,
  adminHandlePrivacyRequest,
  adminListAuditLogs,
  adminReviewProfileDecision,
  adminRunRetentionJob,
  adminSendInterestNotification,
  adminSetUserAccountStatus,
  adminUpdateCasePayment,
  adminUpdatePermittedProfileInfo,
  adminUpsertContentPage,
  adminUpsertFaq,
  adminUpsertLookupItem,
  adminUpsertPlan,
  adminUpsertSetting,
  adminUpsertSuccessStory,
  approveAndSendSuggestion,
  changeAdminPassword,
  findAndRankMatches,
  getAdminDashboardMetrics,
  getAdminOverview,
  getStaffCaseFullProfile,
  listAdminMatchRequests,
  getStaffCaseWorkspace,
  getStaffQueueOverview,
  listAdminUsersAndProfiles,
  listModerationAndFlagsQueue,
  listStaffContactMessages,
  listStaffEnquiries,
  listStaffIntroductionsQueue,
  listStaffLedgerEntries,
  listStaffMeetingsQueue,
  logCallAttempt,
  loginAdminWithPassword,
  markIntroductionDetailsShared,
  moderateMediaItem,
  recordConsent,
  recordLedgerReceiptDal,
  recordMeetingOutcome,
  recordRefundDal,
  requestLedgerVoidDal,
  resolveFlagStatus,
  revealCasePhone,
  revokeStaffSession,
  scheduleMeeting,
  selfAssignCase,
  transitionCaseState,
  UnauthorizedError,
  updateStaffContactMessage,
  updateStaffEnquiry,
  verifyLedgerReceiptDal,
  verifyLedgerVoidDal,
  verifyRefundDal,
  type StaffQueueTab,
} from "@/dal";
import type { CaseState, ClosedOutcome, TransitionId } from "@/domain/stateMachine";
import { deriveCsrfToken, verifyOriginAndHost } from "@/security/csrf";

export const adminRouter = Router();

const adminLoginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

adminRouter.post("/api/admin/auth/login", async (req, res) => {
  try {
    const env = getEnv();
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins(), {
      internalProxySecret: env.INTERNAL_PROXY_SECRET,
    });
    if (!originCheck.ok) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(401).json({ error: originCheck.reason });
    }

    const body = adminLoginSchema.parse(req.body);
    const principal = buildAnonymousPrincipal(req);
    const previousToken = parseSessionCookie(req, "staff") ?? undefined;

    const result = await loginAdminWithPassword(principal, {
      email: body.email,
      password: body.password,
      previousSessionToken: previousToken,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    applyHeaders(res, NO_STORE_HEADERS);
    setSessionCookie(res, getStaffCookieName(), result.sessionToken, {
      maxAgeSeconds: 12 * 60 * 60,
      sameSite: "strict",
    });
    return res.status(200).json({
      adminId: result.adminPrincipal.staffId,
      displayName: result.adminPrincipal.displayName,
      csrfToken,
    });
  } catch (err) {
    return handleApiError(res, err, "Authentication failed");
  }
});

adminRouter.post("/api/admin/auth/logout", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    await revokeStaffSession(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    clearSessionCookie(res, getStaffCookieName(), "strict");
    return res.status(200).json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return res.status(401).json({ error: err.message });
    }
    return res.status(500).json({ error: "Logout failed" });
  }
});

const adminChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(1).max(128),
  confirmPassword: z.string().min(1).max(128),
});

adminRouter.post("/api/admin/auth/change-password", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = adminChangePasswordSchema.parse(req.body);
    await changeAdminPassword(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      ok: true,
      message: "Administrator password updated successfully.",
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to change administrator password");
  }
});

const caseActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reveal_phone") }),
  z.object({ action: z.literal("full_profile") }),
  z.object({
    action: z.literal("log_call"),
    calledParty: z.enum(["submitter", "subject", "counterparty"]),
    calledDifferentNumber: z.boolean(),
    outcome: z.enum([
      "reached",
      "no_answer",
      "busy",
      "switched_off",
      "wrong_number",
      "declined",
      "callback_requested",
    ]),
    recordingNoticeGiven: z.boolean(),
    recordingConsent: z.enum(["yes", "no", "not_recorded"]),
    notes: z.string().max(1000).optional().nullable(),
    nextCallbackAt: z.number().int().positive().optional().nullable(),
  }),
  z.object({
    action: z.literal("record_consent"),
    profileId: z.string().min(4).max(64),
    consentType: z.enum(["listing", "share_details", "call_recording", "marketing"]),
    scopeRef: z.string().max(120).optional(),
    status: z.enum(["granted", "withdrawn"]),
    givenBy: z.enum(["subject", "submitter"]),
    method: z.enum(["phone_call", "written", "in_person"]),
    callLogId: z.string().max(64).optional().nullable(),
    calledDifferentNumber: z.boolean().optional().nullable(),
    noticeVersion: z.string().min(1).max(32).default("2026.1"),
    purposeCode: z.string().min(1).max(64).default("verification"),
    evidenceNote: z.string().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("transition"),
    transitionId: z.string().min(2).max(8),
    toState: z.string().min(2).max(40),
    expectedVersion: z.number().int().positive(),
    closedOutcome: z.enum(["Matched", "Withdrawn", "Expired", "Rejected"]).optional().nullable(),
    reasonCode: z.string().max(64).optional().nullable(),
    notes: z.string().max(1000).optional().nullable(),
    planId: z.string().max(64).optional().nullable(),
    checklist: z
      .object({
        submitterIdentity: z.boolean(),
        relationship: z.boolean(),
        subjectConsent: z.boolean(),
        minimumAge: z.boolean(),
        serviceExplained: z.boolean(),
        offsitePaymentExplained: z.boolean(),
        recordingNotice: z.boolean().optional(),
      })
      .optional()
      .nullable(),
  }),
]);

adminRouter.get("/api/admin/cases/:id", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const workspace = await getStaffCaseWorkspace(principal, req.params.id);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(workspace);
  } catch (err) {
    return handleApiError(res, err, "Unable to load case workspace");
  }
});

adminRouter.post("/api/admin/cases/:id", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const id = req.params.id;
    const body = caseActionSchema.parse(req.body);

    applyHeaders(res, NO_STORE_HEADERS);
    if (body.action === "reveal_phone") {
      return res.status(200).json(await revealCasePhone(principal, id));
    }
    if (body.action === "full_profile") {
      return res.status(200).json(await getStaffCaseFullProfile(principal, id));
    }
    if (body.action === "log_call") {
      return res.status(201).json(await logCallAttempt(principal, { caseId: id, ...body }));
    }
    if (body.action === "record_consent") {
      return res.status(201).json(await recordConsent(principal, { caseId: id, ...body }));
    }

    const result = await transitionCaseState(principal, {
      caseId: id,
      transitionId: body.transitionId as TransitionId,
      toState: body.toState as CaseState,
      expectedVersion: body.expectedVersion,
      closedOutcome: body.closedOutcome as ClosedOutcome | null | undefined,
      reasonCode: body.reasonCode,
      notes: body.notes,
      planId: body.planId,
      checklist: body.checklist,
    });
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to update case");
  }
});

const enquiryUpdateSchema = z.object({
  enquiryId: z.string().min(4).max(64),
  status: z.enum(["new", "contacted", "quoted", "won", "lost", "closed"]),
  notes: z.string().max(1000).optional().nullable(),
});

adminRouter.get("/api/admin/enquiries", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const enquiries = await listStaffEnquiries(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ enquiries });
  } catch (err) {
    return handleApiError(res, err, "Unable to load event enquiries");
  }
});

adminRouter.post("/api/admin/enquiries", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = enquiryUpdateSchema.parse(req.body);
    await updateStaffEnquiry(principal, body.enquiryId, {
      status: body.status,
      notes: body.notes,
    });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return handleApiError(res, err, "Unable to update event enquiry");
  }
});

const introActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("share_details"),
    introductionId: z.string().min(4).max(64),
    aConsentId: z.string().min(4).max(64),
    bConsentId: z.string().min(4).max(64),
  }),
  z.object({
    action: z.literal("schedule_meeting"),
    introductionId: z.string().min(4).max(64),
    scheduledAt: z.number().int().positive(),
    mode: z.enum(["office", "other_venue", "video", "phone"]),
    locationNote: z.string().max(400).optional().nullable(),
  }),
  z.object({
    action: z.literal("send_interest_notification"),
    requestId: z.string().min(4).max(64),
  }),
]);

adminRouter.get("/api/admin/introductions", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const [items, matchRequests] = await Promise.all([
      listStaffIntroductionsQueue(principal),
      listAdminMatchRequests(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ introductions: items, matchRequests });
  } catch (err) {
    return handleApiError(res, err, "Unable to load introductions");
  }
});

adminRouter.post("/api/admin/introductions", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = introActionSchema.parse(req.body);
    applyHeaders(res, NO_STORE_HEADERS);

    if (body.action === "send_interest_notification") {
      const result = await adminSendInterestNotification(principal, body.requestId);
      return res.status(200).json(result);
    }
    if (body.action === "share_details") {
      await markIntroductionDetailsShared(principal, body);
      return res.status(200).json({ ok: true });
    }

    const result = await scheduleMeeting(principal, body);
    return res.status(201).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to update introduction");
  }
});

const ledgerActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("record"),
    caseId: z.string().min(4).max(64),
    planId: z.string().max(64).optional().nullable(),
    amountPaise: z.number().int().positive(),
    mode: z.enum(["upi", "bank_transfer", "cash"]),
    transactionRef: z.string().max(40).optional().nullable(),
    receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    notes: z.string().max(400).optional().nullable(),
    amountOverrideReason: z.string().max(400).optional().nullable(),
  }),
  z.object({ action: z.literal("verify"), entryId: z.string().min(4).max(64) }),
  z.object({
    action: z.literal("request_void"),
    entryId: z.string().min(4).max(64),
    voidReason: z.string().min(4).max(400),
  }),
  z.object({ action: z.literal("verify_void"), entryId: z.string().min(4).max(64) }),
  z.object({
    action: z.literal("record_refund"),
    ledgerEntryId: z.string().min(4).max(64),
    amountPaise: z.number().int().positive(),
    mode: z.enum(["upi", "bank_transfer", "cash"]),
    transactionRef: z.string().max(40).optional().nullable(),
    reason: z.string().min(4).max(400),
    refundedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({ action: z.literal("verify_refund"), refundId: z.string().min(4).max(64) }),
]);

adminRouter.get("/api/admin/ledger", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const status = req.query.status ? String(req.query.status) : undefined;
    const data = await listStaffLedgerEntries(principal, { status });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(data);
  } catch (err) {
    return handleApiError(res, err, "Unable to load ledger");
  }
});

adminRouter.post("/api/admin/ledger", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = ledgerActionSchema.parse(req.body);
    applyHeaders(res, NO_STORE_HEADERS);

    if (body.action === "record") {
      return res.status(201).json({ entry: await recordLedgerReceiptDal(principal, body) });
    }
    if (body.action === "verify") {
      return res.status(200).json({ entry: await verifyLedgerReceiptDal(principal, body.entryId) });
    }
    if (body.action === "request_void") {
      return res
        .status(200)
        .json({ entry: await requestLedgerVoidDal(principal, body.entryId, body.voidReason) });
    }
    if (body.action === "verify_void") {
      return res.status(200).json({ entry: await verifyLedgerVoidDal(principal, body.entryId) });
    }
    if (body.action === "record_refund") {
      return res.status(201).json({ refund: await recordRefundDal(principal, body) });
    }
    return res.status(200).json({ refund: await verifyRefundDal(principal, body.refundId) });
  } catch (err) {
    return handleApiError(res, err, "Unable to update ledger");
  }
});

adminRouter.get("/api/admin/matching/:caseId", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const candidates = await findAndRankMatches(principal, req.params.caseId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ candidates });
  } catch (err) {
    return handleApiError(res, err, "Unable to run matching");
  }
});

adminRouter.post("/api/admin/matching/:caseId", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const { caseId } = req.params;
    const body = z.object({ candidateProfileId: z.string().min(4).max(64) }).parse(req.body);

    const candidates = await findAndRankMatches(principal, caseId);
    const match = candidates.find((c) => c.candidateProfileId === body.candidateProfileId);
    if (!match) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res
        .status(409)
        .json({ error: "Selected candidate is not currently eligible for matching" });
    }

    const result = await approveAndSendSuggestion(principal, { caseId, candidate: match });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to approve match suggestion");
  }
});

const outcomeSchema = z.object({
  meetingId: z.string().min(4).max(64),
  aOutcome: z.enum(["proceeding", "not_proceeding", "undecided"]),
  bOutcome: z.enum(["proceeding", "not_proceeding", "undecided"]),
  outcomeNotes: z.string().max(1000).optional().nullable(),
});

adminRouter.get("/api/admin/meetings", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const items = await listStaffMeetingsQueue(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ meetings: items });
  } catch (err) {
    return handleApiError(res, err, "Unable to load meetings");
  }
});

adminRouter.post("/api/admin/meetings", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = outcomeSchema.parse(req.body);
    const result = await recordMeetingOutcome(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to record meeting outcome");
  }
});

const messageUpdateSchema = z.object({
  messageId: z.string().min(4).max(64),
  status: z.enum(["new", "contacted", "quoted", "won", "lost", "closed"]),
  notes: z.string().max(1000).optional().nullable(),
});

adminRouter.get("/api/admin/messages", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const messages = await listStaffContactMessages(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ messages });
  } catch (err) {
    return handleApiError(res, err, "Unable to load contact messages");
  }
});

adminRouter.post("/api/admin/messages", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = messageUpdateSchema.parse(req.body);
    await updateStaffContactMessage(principal, body.messageId, {
      status: body.status,
      notes: body.notes,
    });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return handleApiError(res, err, "Unable to update contact message");
  }
});

const adminActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert_content"),
    slug: z.enum(["about"]),
    locale: z.enum(["en", "te", "hi"]).default("en"),
    title: z.string().min(2).max(160),
    bodyMd: z.string().min(10).max(20000),
    status: z.enum(["draft", "published"]),
  }),
  z.object({
    action: z.literal("upsert_faq"),
    id: z.string().max(64).optional(),
    category: z.string().max(64).default("general"),
    question: z.string().min(5).max(300),
    answerMd: z.string().min(5).max(4000),
    sortOrder: z.number().int().min(0).max(999).default(0),
    published: z.boolean(),
  }),
  z.object({
    action: z.literal("upsert_story"),
    id: z.string().max(64).optional(),
    title: z.string().min(3).max(200),
    summaryMd: z.string().min(10).max(4000),
    consentEvidenceRef: z.string().min(3).max(200),
    published: z.boolean(),
  }),
  z.object({
    action: z.literal("upsert_plan"),
    id: z.string().max(64).optional(),
    key: z.string().min(2).max(40),
    name: z.string().min(2).max(80),
    pricePaise: z.number().int().positive(),
    validityDays: z.number().int().positive(),
    inclusions: z.array(z.string().max(200)).min(1),
    isPublic: z.boolean(),
    active: z.boolean(),
    sortOrder: z.number().int().default(0),
  }),
  z.object({
    action: z.literal("upsert_lookup"),
    id: z.string().max(64).optional(),
    listKey: z.string().min(2).max(40),
    parentId: z.string().max(64).optional().nullable(),
    labelEn: z.string().min(1).max(120),
    labelTe: z.string().max(120).optional().nullable(),
    labelHi: z.string().max(120).optional().nullable(),
    rank: z.number().int().default(0),
    active: z.boolean(),
  }),
  z.object({
    action: z.literal("upsert_setting"),
    key: z.string().min(2).max(64),
    value: z.unknown(),
  }),
  z.object({
    action: z.literal("retention_run"),
    jobKey: z.enum(["abandoned_drafts", "expired_exports"]),
    mode: z.enum(["preview", "execute"]),
    previewRunId: z.string().max(64).optional().nullable(),
    confirmText: z.string().max(40).optional().nullable(),
  }),
  z.object({
    action: z.literal("handle_privacy_request"),
    requestId: z.string().min(4).max(64),
    status: z.enum(["in_progress", "completed", "rejected"]),
    legalHoldReason: z.string().max(400).optional().nullable(),
  }),
]);

adminRouter.get("/api/admin/overview", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const view = req.query.view ? String(req.query.view) : null;
    applyHeaders(res, NO_STORE_HEADERS);

    if (view === "audit") {
      const actionFilter = req.query.action ? String(req.query.action) : undefined;
      const logs = await adminListAuditLogs(principal, { actionFilter });
      return res.status(200).json({ auditLogs: logs });
    }
    const [overview, metrics] = await Promise.all([
      getAdminOverview(principal),
      getAdminDashboardMetrics(principal),
    ]);
    return res.status(200).json({ ...overview, metrics });
  } catch (err) {
    return handleApiError(res, err, "Unable to load admin console");
  }
});

adminRouter.post("/api/admin/overview", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = adminActionSchema.parse(req.body);
    applyHeaders(res, NO_STORE_HEADERS);

    if (body.action === "upsert_content") {
      await adminUpsertContentPage(principal, body);
      return res.status(200).json({ ok: true });
    }
    if (body.action === "upsert_faq") {
      return res.status(200).json(await adminUpsertFaq(principal, body));
    }
    if (body.action === "upsert_story") {
      return res.status(200).json(await adminUpsertSuccessStory(principal, body));
    }
    if (body.action === "upsert_plan") {
      return res.status(200).json(await adminUpsertPlan(principal, body));
    }
    if (body.action === "upsert_lookup") {
      return res.status(200).json(await adminUpsertLookupItem(principal, body));
    }
    if (body.action === "upsert_setting") {
      await adminUpsertSetting(principal, body.key, body.value);
      return res.status(200).json({ ok: true });
    }
    if (body.action === "retention_run") {
      return res.status(200).json(await adminRunRetentionJob(principal, body));
    }

    await adminHandlePrivacyRequest(principal, body.requestId, body);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return handleApiError(res, err, "Unable to execute admin action");
  }
});

adminRouter.get("/api/admin/queue", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const rawTab = String(req.query.tab ?? "new");
    const tab = (
      ["registered", "new", "callbacks", "my_cases", "stage2_review", "active"].includes(rawTab)
        ? rawTab
        : "new"
    ) as StaffQueueTab;
    const data = await getStaffQueueOverview(principal, { tab });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(data);
  } catch (err) {
    return handleApiError(res, err, "Unable to load queue");
  }
});

adminRouter.post("/api/admin/queue", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const { caseId } = z.object({ caseId: z.string().min(4).max(64) }).parse(req.body);
    await selfAssignCase(principal, caseId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return handleApiError(res, err, "Unable to assign case");
  }
});

const reviewActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("moderate"),
    kind: z.enum(["photo", "document"]),
    itemId: z.string().min(4).max(64),
    decision: z.enum(["approved", "rejected"]),
    rejectionReason: z.string().max(400).optional().nullable(),
  }),
  z.object({
    action: z.literal("resolve_flag"),
    kind: z.enum(["duplicate", "risk"]),
    flagId: z.string().min(4).max(64),
    status: z.enum(["dismissed", "confirmed", "resolved"]),
  }),
]);

adminRouter.get("/api/admin/review", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await listModerationAndFlagsQueue(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(data);
  } catch (err) {
    return handleApiError(res, err, "Unable to load review queue");
  }
});

adminRouter.post("/api/admin/review", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = reviewActionSchema.parse(req.body);
    applyHeaders(res, NO_STORE_HEADERS);

    if (body.action === "moderate") {
      await moderateMediaItem(principal, body);
      return res.status(200).json({ ok: true });
    }

    await resolveFlagStatus(principal, body);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return handleApiError(res, err, "Unable to submit moderation action");
  }
});

const usersActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_account_status"),
    accountId: z.string().min(4).max(64),
    status: z.enum(["active", "suspended"]),
  }),
  z.object({
    action: z.literal("edit_profile"),
    profileId: z.string().min(4).max(64),
    educationSummary: z.string().max(180).optional().nullable(),
    occupationSummary: z.string().max(180).optional().nullable(),
    showcasePublic: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("review_profile"),
    caseId: z.string().min(4).max(64),
    decision: z.enum(["approve", "reject", "request_changes"]),
    reason: z.string().max(200).optional().nullable(),
  }),
  z.object({
    action: z.literal("update_payment"),
    caseId: z.string().min(4).max(64),
    feeTotalPaise: z.number().int().min(0),
    amountPaidPaise: z.number().int().min(0),
    processAction: z.enum(["save", "accept", "reject"]).optional(),
  }),
]);

adminRouter.get("/api/admin/users", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    applyHeaders(res, NO_STORE_HEADERS);
    const profileId = req.query.profileId ? String(req.query.profileId) : null;
    if (profileId) {
      const detail = await adminGetBiodataDetail(principal, profileId);
      return res.status(200).json(detail);
    }

    const search = String(req.query.search ?? "");
    const accountStatus = String(req.query.status ?? "all") as
      | "all"
      | "active"
      | "suspended";
    const approvalFilter = String(req.query.approval ?? "all") as
      | "all"
      | "pending"
      | "approved"
      | "rejected"
      | "no_profile";
    const page = Number(req.query.page ?? "1") || 1;
    const pageSize = Number(req.query.pageSize ?? "15") || 15;

    const data = await listAdminUsersAndProfiles(principal, {
      search,
      accountStatus,
      approvalFilter,
      page,
      pageSize,
    });
    return res.status(200).json(data);
  } catch (err) {
    return handleApiError(res, err, "Unable to load users and profiles");
  }
});

adminRouter.get("/api/admin/users/:accountId", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await adminGetUserWorkspace(principal, req.params.accountId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(data);
  } catch (err) {
    return handleApiError(res, err, "Unable to load user workspace");
  }
});

adminRouter.post("/api/admin/users", async (req, res) => {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = usersActionSchema.parse(req.body);
    applyHeaders(res, NO_STORE_HEADERS);

    if (body.action === "set_account_status") {
      await adminSetUserAccountStatus(principal, {
        accountId: body.accountId,
        status: body.status,
      });
      return res.status(200).json({ ok: true });
    }
    if (body.action === "edit_profile") {
      await adminUpdatePermittedProfileInfo(principal, body);
      return res.status(200).json({ ok: true });
    }
    if (body.action === "update_payment") {
      const result = await adminUpdateCasePayment(principal, body);
      return res.status(200).json(result);
    }

    const result = await adminReviewProfileDecision(principal, body);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to update user or profile");
  }
});
