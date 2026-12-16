import { Router } from "express";
import { z } from "zod";
import {
  clearSessionCookie,
  getMemberCookieName,
} from "@/auth/cookies";
import { applyHeaders, handleApiError, NO_STORE_HEADERS } from "@/auth/http";
import { buildAnonymousPrincipal, requireMemberPrincipal } from "@/auth/principals";
import {
  changeMemberPassword,
  confirmEmailVerificationToken,
  createMemberPrivacyRequest,
  deleteIntakeDraft,
  deleteMemberPhoto,
  deleteOwnAccountCompletely,
  downloadMemberDataExport,
  getLatestIntakeDraft,
  getMemberDashboard,
  getMemberProfileDetail,
  getOwnAccountSummary,
  listMemberNotifications,
  listMemberPrivacyRequests,
  listMemberSuggestions,
  markMemberNotificationRead,
  recordMemberProfileView,
  requestAccountEmailVerification,
  requestBiodataEditUnlock,
  requestCaseCallback,
  respondToIncomingMatchRequest,
  respondToSuggestion,
  saveIntakeDraft,
  saveStage2Biodata,
  submitMemberMatchRequest,
  submitStage1Case,
  toggleMemberShortlist,
  toggleProfilePause,
  transitionCaseState,
  updateOwnAccountSettings,
} from "@/dal";

export const accountRouter = Router();

accountRouter.get("/api/account/dashboard", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const summary = await getMemberDashboard(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(summary);
  } catch (err) {
    return handleApiError(res, err, "Unable to load member dashboard");
  }
});

const draftSchema = z.object({
  draftId: z.string().max(64).optional().nullable(),
  profileId: z.string().max(64).optional().nullable(),
  step: z.number().int().min(1).max(6),
  data: z.record(z.string(), z.unknown()),
});

accountRouter.get("/api/account/drafts", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const draft = await getLatestIntakeDraft(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ draft });
  } catch (err) {
    return handleApiError(res, err, "Unable to load draft");
  }
});

accountRouter.put("/api/account/drafts", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = draftSchema.parse(req.body);
    const result = await saveIntakeDraft(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to save draft");
  }
});

accountRouter.delete("/api/account/drafts", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const { draftId } = z.object({ draftId: z.string().min(4).max(64) }).parse(req.body);
    await deleteIntakeDraft(principal, draftId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return handleApiError(res, err, "Unable to delete draft");
  }
});

accountRouter.post("/api/account/email/verify", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const { email } = z.object({ email: z.string().email().max(160) }).parse(req.body);
    const result = await requestAccountEmailVerification(principal, email);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      requested: true,
      expiresAt: result.expiresAt,
      devVerificationUrl:
        process.env.NODE_ENV !== "production"
          ? `/api/account/email/verify?token=${encodeURIComponent(result.verificationToken)}`
          : undefined,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to start email verification");
  }
});

accountRouter.get("/api/account/email/verify", async (req, res) => {
  try {
    const token = req.query.token ? String(req.query.token) : null;
    if (!token) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(400).json({ error: "Missing verification token" });
    }
    const principal = buildAnonymousPrincipal(req);
    const result = await confirmEmailVerificationToken(principal, token);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to verify email");
  }
});

const intakeSchema = z.object({
  draftId: z.string().max(64).optional().nullable(),
  relationship: z.enum([
    "self",
    "son",
    "daughter",
    "brother",
    "sister",
    "friend",
    "relative",
  ]),
  subjectName: z.string().min(2).max(120),
  gender: z.enum(["male", "female"]),
  dobIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must be YYYY-MM-DD"),
  maritalStatus: z.enum([
    "never_married",
    "divorced",
    "widowed",
    "awaiting_divorce",
    "annulled",
  ]),
  religionId: z.string().min(1).max(64),
  casteId: z.string().max(64).optional().nullable(),
  denominationId: z.string().max(64).optional().nullable(),
  communityOther: z.string().max(120).optional().nullable(),
  stateId: z.string().min(1).max(64),
  cityId: z.string().max(64).optional().nullable(),
  educationSummary: z.string().max(180).optional().nullable(),
  occupationSummary: z.string().max(180).optional().nullable(),
  heightCm: z.number().int().min(120).max(230).optional().nullable(),
  motherTongueId: z.string().max(64).optional().nullable(),
  diet: z.string().max(40).optional().nullable(),
  smoke: z.string().max(40).optional().nullable(),
  drink: z.string().max(40).optional().nullable(),
  employer: z.string().max(120).optional().nullable(),
  annualIncome: z.string().max(80).optional().nullable(),
  hobbies: z.string().max(300).optional().nullable(),
  gotra: z.string().max(80).optional().nullable(),
  nakshatra: z.string().max(80).optional().nullable(),
  rashi: z.string().max(80).optional().nullable(),
  churchDiocese: z.string().max(120).optional().nullable(),
  family: z
    .object({
      fatherName: z.string().max(120).optional(),
      fatherOccupation: z.string().max(120).optional(),
      motherName: z.string().max(120).optional(),
      motherOccupation: z.string().max(120).optional(),
      siblings: z.string().max(240).optional(),
      nativePlace: z.string().max(120).optional(),
    })
    .optional()
    .nullable(),
  preferences: z
    .object({
      ageMin: z.number().int().min(18).max(85),
      ageMax: z.number().int().min(18).max(85),
      maritalStatuses: z.array(z.string().max(40)).optional(),
      religionIds: z.array(z.string().max(64)).optional(),
      casteIds: z.array(z.string().max(64)).optional(),
      denominationIds: z.array(z.string().max(64)).optional(),
      otherExpectations: z.string().max(600).optional().nullable(),
    })
    .optional()
    .nullable(),
  preferredCallWindow: z.string().max(120).optional().nullable(),
  callLanguage: z.enum(["en", "te", "hi"]).optional().nullable(),
  subjectCannotConsent: z.boolean().optional(),
  phone: z.string().min(10).max(20).optional(),
  declarationsAccepted: z.object({
    authorised: z.boolean(),
    adultKnows: z.boolean(),
    privacyNotice: z.boolean(),
    offsitePaymentUnderstood: z.boolean(),
  }),
});

accountRouter.post("/api/account/intake", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = intakeSchema.parse(req.body);
    const result = await submitStage1Case(principal, body);
    if (body.draftId) {
      await deleteIntakeDraft(principal, body.draftId);
    }
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to submit Stage 1 request");
  }
});

accountRouter.get("/api/account/notifications", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const items = await listMemberNotifications(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ notifications: items });
  } catch (err) {
    return handleApiError(res, err, "Unable to load notifications");
  }
});

accountRouter.patch("/api/account/notifications", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const { notificationId } = z
      .object({ notificationId: z.string().min(4).max(64) })
      .parse(req.body);
    await markMemberNotificationRead(principal, notificationId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return handleApiError(res, err, "Unable to mark notification as read");
  }
});

const passwordSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
});

accountRouter.post("/api/account/password", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = passwordSchema.parse(req.body);
    await changeMemberPassword(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ok: true, message: "Password updated successfully." });
  } catch (err) {
    return handleApiError(res, err, "Unable to change password");
  }
});

const privacySchema = z.object({
  kind: z.enum(["export", "correction", "delete_profile", "delete_account"]),
  profileId: z.string().max(64).optional().nullable(),
  details: z.string().max(1500).optional().nullable(),
  confirmationText: z.string().max(40).optional().nullable(),
});

accountRouter.get("/api/account/privacy", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const requests = await listMemberPrivacyRequests(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ requests });
  } catch (err) {
    return handleApiError(res, err, "Unable to list privacy requests");
  }
});

accountRouter.post("/api/account/privacy", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = privacySchema.parse(req.body);
    const result = await createMemberPrivacyRequest(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to create privacy request");
  }
});

accountRouter.get("/api/account/privacy/export/:id", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const { filename, content } = await downloadMemberDataExport(principal, req.params.id);
    applyHeaders(res, NO_STORE_HEADERS);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.status(200).send(content);
  } catch (err) {
    return handleApiError(res, err, "Unable to download export");
  }
});

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pause"), paused: z.boolean() }),
  z.object({
    action: z.literal("withdraw"),
    caseId: z.string().min(4).max(64),
    expectedVersion: z.number().int().positive(),
    reason: z.string().max(400).optional(),
  }),
]);

accountRouter.post("/api/account/profiles/:id/actions", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = actionSchema.parse(req.body);

    if (body.action === "pause") {
      const result = await toggleProfilePause(principal, req.params.id, body.paused);
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(200).json(result);
    }

    const result = await transitionCaseState(principal, {
      caseId: body.caseId,
      toState: "Closed",
      transitionId: "T33",
      expectedVersion: body.expectedVersion,
      closedOutcome: "Withdrawn",
      notes: body.reason ?? "Withdrawn by member",
    });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to complete profile action");
  }
});

const stage2Schema = z.object({
  heightCm: z.number().int().min(120).max(230).optional().nullable(),
  diet: z.string().max(40).optional().nullable(),
  smoke: z.string().max(40).optional().nullable(),
  drink: z.string().max(40).optional().nullable(),
  motherTongueId: z.string().max(64).optional().nullable(),
  religionId: z.string().min(1).max(64).optional(),
  casteId: z.string().max(64).optional().nullable(),
  denominationId: z.string().max(64).optional().nullable(),
  communityOther: z.string().max(120).optional().nullable(),
  educationSummary: z.string().max(180).optional().nullable(),
  occupationSummary: z.string().max(180).optional().nullable(),
  subjectName: z.string().max(120).optional().nullable(),
  gender: z.enum(["male", "female"]).optional().nullable(),
  dobIso: z.string().optional().nullable(),
  fullName: z.string().max(160).optional().nullable(),
  weightKg: z.number().int().min(30).max(200).optional().nullable(),
  complexion: z.string().max(40).optional().nullable(),
  bodyType: z.string().max(40).optional().nullable(),
  disabilityNote: z.string().max(300).optional().nullable(),
  languagesKnown: z.array(z.string().max(40)).optional(),
  childrenCount: z.number().int().min(0).max(10).optional().nullable(),
  hobbies: z.string().max(300).optional().nullable(),
  birthTimePlace: z.string().max(160).optional().nullable(),
  gotra: z.string().max(80).optional().nullable(),
  nakshatra: z.string().max(80).optional().nullable(),
  rashi: z.string().max(80).optional().nullable(),
  dosham: z.string().max(80).optional().nullable(),
  churchDiocese: z.string().max(120).optional().nullable(),
  highestQualificationId: z.string().max(64).optional().nullable(),
  institution: z.string().max(140).optional().nullable(),
  yearOfPassing: z.string().max(20).optional().nullable(),
  currentCity: z.string().max(120).optional().nullable(),
  workCity: z.string().max(120).optional().nullable(),
  additionalQualifications: z.string().max(240).optional().nullable(),
  designation: z.string().max(120).optional().nullable(),
  employer: z.string().max(120).optional().nullable(),
  employmentType: z.string().max(40).optional().nullable(),
  workCityId: z.string().max(64).optional().nullable(),
  annualIncome: z.string().max(80).optional().nullable(),
  family: z
    .object({
      fatherName: z.string().max(120).optional(),
      fatherOccupation: z.string().max(120).optional(),
      motherName: z.string().max(120).optional(),
      motherOccupation: z.string().max(120).optional(),
      siblings: z.string().max(240).optional(),
      nativePlace: z.string().max(120).optional(),
      familyValues: z.string().max(180).optional(),
      personality: z.string().max(240).optional(),
      lifestyle: z.string().max(180).optional(),
      contactPerson: z.string().max(80).optional(),
      contactEmail: z.string().max(160).optional(),
    })
    .optional()
    .nullable(),
  familyContactPhone: z.string().max(20).optional().nullable(),
  alternatePhone: z.string().max(20).optional().nullable(),
  address: z.string().max(400).optional().nullable(),
  preferences: z.object({
    ageMin: z.number().int().min(18).max(85),
    ageMax: z.number().int().min(18).max(85),
    heightMinCm: z.number().int().min(120).max(230).optional().nullable(),
    heightMaxCm: z.number().int().min(120).max(230).optional().nullable(),
    maritalStatuses: z.array(z.string().max(40)).min(1),
    religionIds: z.array(z.string().max(64)).optional(),
    casteIds: z.array(z.string().max(64)).optional(),
    denominationIds: z.array(z.string().max(64)).optional(),
    educationMinRank: z.number().int().min(1).max(10).optional().nullable(),
    occupationIds: z.array(z.string().max(64)).optional(),
    stateIds: z.array(z.string().max(64)).optional(),
    cityIds: z.array(z.string().max(64)).optional(),
    diets: z.array(z.string().max(40)).optional(),
    strictFlags: z.record(z.string(), z.boolean()).optional(),
    otherExpectations: z.string().max(600).optional().nullable(),
  }),
  visibility: z
    .record(
      z.enum([
        "religion",
        "caste",
        "horoscope",
        "income",
        "family",
        "photos",
        "contact",
      ]),
      z.enum(["staff_only", "after_mutual_consent"]),
    )
    .optional(),
  grantCategoryConsents: z
    .array(
      z.enum([
        "cat_religion",
        "cat_caste",
        "cat_horoscope",
        "cat_photos",
        "cat_income",
        "cat_family",
      ]),
    )
    .optional(),
  showcasePublic: z.boolean().optional(),
  submitForReview: z.boolean().optional(),
  expectedCaseVersion: z.number().int().optional(),
});

accountRouter.get("/api/account/profiles/:id/biodata", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const detail = await getMemberProfileDetail(principal, req.params.id);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(detail);
  } catch (err) {
    return handleApiError(res, err, "Unable to load Stage 2 profile");
  }
});

accountRouter.put("/api/account/profiles/:id/biodata", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = stage2Schema.parse(req.body);
    const result = await saveStage2Biodata(principal, req.params.id, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to save Stage 2 biodata");
  }
});

accountRouter.post("/api/account/profiles/:id/request-unlock", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const reason = typeof req.body?.reason === "string" ? req.body.reason : null;
    const result = await requestBiodataEditUnlock(principal, req.params.id, reason);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to request biodata unlock");
  }
});

accountRouter.delete("/api/account/profiles/:id/photos/:photoId", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const result = await deleteMemberPhoto(principal, {
      profileId: req.params.id,
      photoId: req.params.photoId,
    });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to delete photo");
  }
});

const callbackSchema = z.object({
  caseId: z.string().min(4).max(64),
  windowStart: z.number().int().positive().optional(),
  windowEnd: z.number().int().positive().optional(),
});

accountRouter.post("/api/account/profiles/:id/callback", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = callbackSchema.parse(req.body);
    const now = Date.now();
    const result = await requestCaseCallback(principal, body.caseId, {
      windowStart: body.windowStart ?? now + 60 * 60 * 1000,
      windowEnd: body.windowEnd ?? now + 3 * 60 * 60 * 1000,
      now,
    });
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(201).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to request callback");
  }
});

const settingsSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  preferredLanguage: z.enum(["en", "te", "hi"]).optional(),
});

accountRouter.get("/api/account/settings", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const summary = await getOwnAccountSummary(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(summary);
  } catch (err) {
    return handleApiError(res, err, "Unable to load account settings");
  }
});

accountRouter.patch("/api/account/settings", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = settingsSchema.parse(req.body);
    const result = await updateOwnAccountSettings(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to update account settings");
  }
});

const deleteAccountSchema = z.object({
  currentPassword: z.string().max(128).optional().default(""),
  confirmationText: z.string().min(1).max(20),
});

accountRouter.delete("/api/account/settings", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = deleteAccountSchema.parse(req.body);
    const result = await deleteOwnAccountCompletely(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    clearSessionCookie(res, getMemberCookieName(), "lax");
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to delete account");
  }
});

accountRouter.get("/api/account/suggestions", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const caseId = req.query.caseId ? String(req.query.caseId) : null;
    if (!caseId) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(400).json({ error: "caseId is required" });
    }
    const items = await listMemberSuggestions(principal, caseId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ suggestions: items });
  } catch (err) {
    return handleApiError(res, err, "Unable to load suggestions");
  }
});

const respondSchema = z.object({
  suggestionId: z.string().min(4).max(64),
  interested: z.boolean(),
});

accountRouter.post("/api/account/suggestions", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = respondSchema.parse(req.body);
    const result = await respondToSuggestion(principal, body.suggestionId, body.interested);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to record suggestion response");
  }
});

const findMatchActionSchema = z.object({
  caseId: z.string().min(4).max(64),
  targetProfileId: z.string().min(4).max(64),
  actionType: z.enum(["like", "accept"]),
});

accountRouter.post("/api/account/find-matches", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = findMatchActionSchema.parse(req.body);
    const result = await submitMemberMatchRequest(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to submit match interest");
  }
});

const findMatchRespondSchema = z.object({
  requestId: z.string().min(4).max(64),
  decision: z.enum(["accept", "reject", "pending"]),
});

accountRouter.post("/api/account/find-matches/respond", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = findMatchRespondSchema.parse(req.body);
    const result = await respondToIncomingMatchRequest(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to respond to match request");
  }
});

const shortlistAndViewSchema = z.object({
  caseId: z.string().min(4).max(64),
  targetProfileId: z.string().min(4).max(64),
});

accountRouter.post("/api/account/find-matches/shortlist", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = shortlistAndViewSchema.parse(req.body);
    const result = await toggleMemberShortlist(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to update shortlist");
  }
});

accountRouter.post("/api/account/find-matches/view", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const body = shortlistAndViewSchema.parse(req.body);
    const result = await recordMemberProfileView(principal, body);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to record profile view");
  }
});
