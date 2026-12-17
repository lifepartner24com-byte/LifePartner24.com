import { Router, type NextFunction, type Request, type Response } from "express";
import { parseSessionCookie } from "@/auth/cookies";
import { applyHeaders, handleApiError, NO_STORE_HEADERS } from "@/auth/http";
import {
  buildAnonymousPrincipal,
  requireMemberPrincipal,
  requireStaffPrincipal,
} from "@/auth/principals";
import { ADMIN_EMAIL } from "@/config/admin";
import { getEnv } from "@/config/env";
import { getDbConnection } from "@/db/client";
import { getCollections } from "@/db/collections";
import {
  adminGetUserWorkspace,
  adminListAuditLogs,
  findAndRankMatches,
  getAdminDashboardMetrics,
  getAdminOverview,
  getLatestIntakeDraft,
  getMemberDashboard,
  getMemberPortalFlags,
  getMemberProfileDetail,
  getOwnAccountSummary,
  getPublicFeaturedProfiles,
  getPublicLookups,
  getPublicNavVisibility,
  getPublicProfileDetail,
  getPublishedContentPage,
  getStaffCaseWorkspace,
  getStaffQueueOverview,
  listAdminMatchRequests,
  listAdminUsersAndProfiles,
  listFindMatchesForMember,
  listMemberNotifications,
  listMemberPrivacyRequests,
  listMemberSuggestions,
  listModerationAndFlagsQueue,
  listOwnSessions,
  listPublishedFaqs,
  listPublishedSuccessStories,
  listPublicPlans,
  listStaffContactMessages,
  listStaffEnquiries,
  listStaffIntroductionsQueue,
  listStaffLedgerEntries,
  listStaffMeetingsQueue,
  lookupMemberSession,
  lookupStaffSession,
  markAllMemberNotificationsRead,
  type StaffQueueTab,
} from "@/dal";
import { deriveCsrfToken } from "@/security/csrf";
import { timingSafeEqualStrings } from "@/services/crypto";

export const internalSsrRouter = Router();

function requireInternalProxySecret(req: Request, res: Response, next: NextFunction) {
  const env = getEnv();
  const expected = env.INTERNAL_PROXY_SECRET?.trim();
  if (expected) {
    const provided = req.headers["x-lp-proxy-secret"];
    const providedStr = Array.isArray(provided) ? provided[0] : provided;
    if (!providedStr || !timingSafeEqualStrings(providedStr, expected)) {
      return res.status(401).json({ error: "Invalid internal proxy secret" });
    }
  }
  return next();
}

internalSsrRouter.use("/api/internal/ssr", requireInternalProxySecret);

internalSsrRouter.get("/api/internal/ssr/shell", async (req, res) => {
  try {
    const anon = buildAnonymousPrincipal(req);
    const memberToken = parseSessionCookie(req, "member");
    const staffToken = parseSessionCookie(req, "staff");

    const [navVisibility, memberSession, adminSession] = await Promise.all([
      getPublicNavVisibility(anon),
      memberToken ? lookupMemberSession(anon, memberToken) : Promise.resolve(null),
      staffToken ? lookupStaffSession(anon, staffToken) : Promise.resolve(null),
    ]);

    const memberFlags = memberSession
      ? await getMemberPortalFlags(memberSession.principal)
      : null;

    const csrfToken = adminSession
      ? deriveCsrfToken(adminSession.csrfSecret, adminSession.principal.sessionId)
      : memberSession
        ? deriveCsrfToken(memberSession.csrfSecret, memberSession.principal.sessionId)
        : null;

    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      navVisibility,
      isMemberSignedIn: Boolean(memberSession),
      isAdminSignedIn: Boolean(adminSession),
      requiresStage1: Boolean(memberSession && !memberFlags?.hasStage1Profile),
      csrfToken,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load shell context");
  }
});

internalSsrRouter.get("/api/internal/ssr/public/home", async (req, res) => {
  try {
    const anon = buildAnonymousPrincipal(req);
    const [featuredProfiles, stories] = await Promise.all([
      getPublicFeaturedProfiles(anon, { limit: 8 }),
      listPublishedSuccessStories(anon, "en"),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ featuredProfiles, stories });
  } catch (err) {
    return handleApiError(res, err, "Unable to load home data");
  }
});

internalSsrRouter.get("/api/internal/ssr/public/page/:slug", async (req, res) => {
  try {
    const anon = buildAnonymousPrincipal(req);
    const locale = req.query.locale ? String(req.query.locale) : "en";
    const page = await getPublishedContentPage(anon, req.params.slug, locale);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ page });
  } catch (err) {
    return handleApiError(res, err, "Unable to load content page");
  }
});

internalSsrRouter.get("/api/internal/ssr/public/plans", async (req, res) => {
  try {
    const anon = buildAnonymousPrincipal(req);
    const plans = await listPublicPlans(anon);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ plans });
  } catch (err) {
    return handleApiError(res, err, "Unable to load plans");
  }
});

internalSsrRouter.get("/api/internal/ssr/public/faqs", async (req, res) => {
  try {
    const anon = buildAnonymousPrincipal(req);
    const locale = req.query.locale ? String(req.query.locale) : "en";
    const faqs = await listPublishedFaqs(anon, locale);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ faqs });
  } catch (err) {
    return handleApiError(res, err, "Unable to load FAQs");
  }
});

internalSsrRouter.get("/api/internal/ssr/public/stories", async (req, res) => {
  try {
    const anon = buildAnonymousPrincipal(req);
    const locale = req.query.locale ? String(req.query.locale) : "en";
    const stories = await listPublishedSuccessStories(anon, locale);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ stories });
  } catch (err) {
    return handleApiError(res, err, "Unable to load success stories");
  }
});

internalSsrRouter.get("/api/internal/ssr/public/profiles/:id", async (req, res) => {
  try {
    const anon = buildAnonymousPrincipal(req);
    const profile = await getPublicProfileDetail(anon, req.params.id);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ profile });
  } catch (err) {
    return handleApiError(res, err, "Unable to load public profile");
  }
});

// Member SSR endpoints
internalSsrRouter.get("/api/internal/ssr/account/overview", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireMemberPrincipal(req, { checkCsrf: false });
    const [dashboard, summary] = await Promise.all([
      getMemberDashboard(principal),
      getOwnAccountSummary(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
      dashboard,
      summary,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load member overview");
  }
});

internalSsrRouter.get("/api/internal/ssr/account/notifications", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireMemberPrincipal(req, { checkCsrf: false });
    await markAllMemberNotificationsRead(principal);
    const [flags, items] = await Promise.all([
      getMemberPortalFlags(principal),
      listMemberNotifications(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
      unreadNotificationsCount: flags.unreadNotificationsCount,
      hasStage1Profile: flags.hasStage1Profile,
      notifications: items,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load notifications");
  }
});

internalSsrRouter.get("/api/internal/ssr/account/privacy", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireMemberPrincipal(req, { checkCsrf: false });
    const [dashboard, requests] = await Promise.all([
      getMemberDashboard(principal),
      listMemberPrivacyRequests(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
      dashboard,
      requests,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load privacy page");
  }
});

internalSsrRouter.get("/api/internal/ssr/account/draft", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireMemberPrincipal(req, { checkCsrf: false });
    const [flags, draft] = await Promise.all([
      getMemberPortalFlags(principal),
      getLatestIntakeDraft(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
      unreadNotificationsCount: flags.unreadNotificationsCount,
      hasStage1Profile: flags.hasStage1Profile,
      draft,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load intake draft");
  }
});

internalSsrRouter.get("/api/internal/ssr/account/profiles/:id/biodata", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireMemberPrincipal(req, { checkCsrf: false });
    const [flags, detail] = await Promise.all([
      getMemberPortalFlags(principal),
      getMemberProfileDetail(principal, req.params.id),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
      unreadNotificationsCount: flags.unreadNotificationsCount,
      hasStage1Profile: flags.hasStage1Profile,
      detail,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load profile biodata");
  }
});

internalSsrRouter.get("/api/internal/ssr/account/sessions", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireMemberPrincipal(req, { checkCsrf: false });
    const [flags, sessions] = await Promise.all([
      getMemberPortalFlags(principal),
      listOwnSessions(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
      unreadNotificationsCount: flags.unreadNotificationsCount,
      hasStage1Profile: flags.hasStage1Profile,
      sessions,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load sessions");
  }
});

internalSsrRouter.get("/api/internal/ssr/account/settings", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireMemberPrincipal(req, { checkCsrf: false });
    const [flags, summary] = await Promise.all([
      getMemberPortalFlags(principal),
      getOwnAccountSummary(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
      unreadNotificationsCount: flags.unreadNotificationsCount,
      hasStage1Profile: flags.hasStage1Profile,
      summary,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load settings");
  }
});

internalSsrRouter.get("/api/internal/ssr/account/suggestions", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireMemberPrincipal(req, { checkCsrf: false });
    const { db } = await getDbConnection();
    const cols = getCollections(db);

    const [profileDocs, caseDocs, unreadNotificationsCount, lookups] = await Promise.all([
      cols.profiles.findAll(
        { accountId: principal.accountId, deletedAt: null },
        { sort: { updatedAt: -1 } },
      ),
      cols.cases.findAll({ accountId: principal.accountId }),
      cols.notifications.countDocuments({
        accountId: principal.accountId,
        channel: "in_app",
        readAt: null,
      }),
      getPublicLookups(principal),
    ]);

    const caseById = new Map(caseDocs.map((c) => [c.id, c]));
    const profileById = new Map(profileDocs.map((p) => [p.id, p]));
    const lookupMap = new Map<string, string>();
    for (const items of Object.values(lookups)) {
      for (const item of items) lookupMap.set(item.id, item.labelEn);
    }

    const dashboard = {
      profiles: profileDocs.map((row) => {
        const c = row.currentCaseId ? (caseById.get(row.currentCaseId) ?? null) : null;
        return {
          profileId: row.id,
          subjectName: row.subjectName,
          relationship: row.relationship,
          gender: row.gender,
          maritalStatus: row.maritalStatus,
          pausedAt: row.pausedAt,
          showcasePublic: Boolean(row.showcasePublic),
          completionPercent: 100,
          caseId: c?.id ?? null,
          refCode: c?.refCode ?? null,
          caseState: c?.state ?? null,
          closedOutcome: c?.closedOutcome ?? null,
          caseVersion: c?.version ?? null,
          openSuggestionsCount: 0,
          hasOpenCallback: false,
          updatedAt: row.updatedAt,
        };
      }),
      unreadNotificationsCount,
    };

    const requestedCaseId = req.query.caseId ? String(req.query.caseId) : null;
    const casesWithIds = dashboard.profiles.filter((p) => p.caseId);
    const activeCaseId =
      (requestedCaseId && casesWithIds.find((c) => c.caseId === requestedCaseId)?.caseId) ||
      casesWithIds[0]?.caseId ||
      null;
    const activeCaseRow = activeCaseId ? (caseById.get(activeCaseId) ?? undefined) : undefined;
    const activeProfileRow = activeCaseRow
      ? (profileById.get(activeCaseRow.profileId) ?? undefined)
      : undefined;

    const [suggestions, findMatches] = activeCaseId
      ? await Promise.all([
          listMemberSuggestions(principal, activeCaseId, {
            skipCaseCheck: Boolean(activeCaseRow),
            preloadedLabelMap: lookupMap,
          }),
          listFindMatchesForMember(principal, activeCaseId, {
            preloadedCase: activeCaseRow,
            preloadedProfile: activeProfileRow,
            preloadedLookupMap: lookupMap,
          }),
        ])
      : [
          [],
          {
            isApproved: false,
            eligibleProfiles: [],
            incomingRequests: [],
            sentRequests: [],
            shortlistedIds: [],
            profileViews: [],
          },
        ];
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
      dashboard,
      activeCaseId,
      suggestions,
      findMatches,
      lookups,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load suggestions");
  }
});

// Admin SSR endpoints
function staffShellPayload(
  principal: { displayName: string; sessionId: string },
  csrfSecret: Buffer,
) {
  return {
    csrfToken: deriveCsrfToken(csrfSecret, principal.sessionId),
    adminName: principal.displayName,
    adminEmail: ADMIN_EMAIL,
  };
}

internalSsrRouter.get("/api/internal/ssr/admin/overview", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const metrics = await getAdminDashboardMetrics(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data: metrics });
  } catch (err) {
    return handleApiError(res, err, "Unable to load admin overview");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/users/:accountId", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await adminGetUserWorkspace(principal, req.params.accountId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load user workspace");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/cases/:id", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await getStaffCaseWorkspace(principal, req.params.id);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load case workspace");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/enquiries", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const [enquiries, messages] = await Promise.all([
      listStaffEnquiries(principal),
      listStaffContactMessages(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      ...staffShellPayload(principal, csrfSecret),
      data: { enquiries, messages },
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load enquiries");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/introductions", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const [data, matchRequests] = await Promise.all([
      listStaffIntroductionsQueue(principal),
      listAdminMatchRequests(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      ...staffShellPayload(principal, csrfSecret),
      data: { introductions: data, matchRequests },
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load introductions");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/ledger", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await listStaffLedgerEntries(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load ledger");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/matching/:caseId", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await findAndRankMatches(principal, req.params.caseId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load matches");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/meetings", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await listStaffMeetingsQueue(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load meetings");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/queue", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const rawTab = String(req.query.tab ?? "new");
    const tab = (
      ["registered", "new", "callbacks", "my_cases", "stage2_review", "active"].includes(rawTab)
        ? rawTab
        : "new"
    ) as StaffQueueTab;
    const data = await getStaffQueueOverview(principal, { tab });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load queue");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/reports", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const [metrics, auditLogs, overview] = await Promise.all([
      getAdminDashboardMetrics(principal),
      adminListAuditLogs(principal),
      getAdminOverview(principal),
    ]);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      ...staffShellPayload(principal, csrfSecret),
      data: { overview, metrics, auditLogs },
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to load reports");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/review", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await listModerationAndFlagsQueue(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load review queue");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/settings", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = await getAdminOverview(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load admin settings");
  }
});

internalSsrRouter.get("/api/internal/ssr/admin/users", async (req, res) => {
  try {
    const { principal, csrfSecret } = await requireStaffPrincipal(req, { checkCsrf: false });
    const rawApproval = String(req.query.approval ?? "all");
    const approvalFilter = (
      ["all", "pending", "approved", "rejected", "no_profile"].includes(rawApproval)
        ? rawApproval
        : "all"
    ) as "all" | "pending" | "approved" | "rejected" | "no_profile";
    const data = await listAdminUsersAndProfiles(principal, {
      approvalFilter,
      page: 1,
      pageSize: 15,
    });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ...staffShellPayload(principal, csrfSecret), data });
  } catch (err) {
    return handleApiError(res, err, "Unable to load users");
  }
});
