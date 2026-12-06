import { Router } from "express";
import { z } from "zod";
import {
  clearSessionCookie,
  getMemberCookieName,
  parseSessionCookie,
  setSessionCookie,
} from "@/auth/cookies";
import {
  applyHeaders,
  handleApiError,
  NO_STORE_HEADERS,
  verifyPublicFormSecurity,
} from "@/auth/http";
import {
  buildAnonymousPrincipal,
  getAllowedOrigins,
  requireMemberPrincipal,
} from "@/auth/principals";
import { getEnv } from "@/config/env";
import {
  listOwnSessions,
  loginMemberWithPassword,
  NotFoundError,
  registerMemberAccount,
  requestMemberPasswordReset,
  resetMemberPasswordWithToken,
  revokeOwnSession,
  UnauthorizedError,
} from "@/dal";
import { deriveCsrfToken, verifyOriginAndHost } from "@/security/csrf";
import { getEmailSender, isEmailConfigured } from "@/services/email";

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email().max(160),
  phone: z.string().min(10).max(20),
  password: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
  termsAccepted: z.literal(true),
  rememberMe: z.boolean().optional().default(true),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

authRouter.post("/api/auth/register", async (req, res) => {
  try {
    const body = registerSchema.parse(req.body);
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website);
    const previousToken = parseSessionCookie(req, "member") ?? undefined;

    const result = await registerMemberAccount(principal, {
      fullName: body.fullName,
      email: body.email,
      phoneRaw: body.phone,
      password: body.password,
      confirmPassword: body.confirmPassword,
      termsAccepted: body.termsAccepted,
      previousSessionToken: previousToken,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    applyHeaders(res, NO_STORE_HEADERS);
    setSessionCookie(res, getMemberCookieName(), result.sessionToken, {
      maxAgeSeconds: body.rememberMe ? 30 * 24 * 60 * 60 : null,
      sameSite: "lax",
    });
    return res.status(201).json({
      accountId: result.accountId,
      fullName: result.fullName,
      csrfToken,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to complete registration");
  }
});

const loginSchema = z.object({
  identifier: z.string().min(3).max(160),
  password: z.string().min(1).max(128),
  rememberMe: z.boolean().optional().default(false),
});

authRouter.post("/api/auth/login", async (req, res) => {
  try {
    const env = getEnv();
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins(), {
      internalProxySecret: env.INTERNAL_PROXY_SECRET,
    });
    if (!originCheck.ok) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(401).json({ error: originCheck.reason });
    }

    const body = loginSchema.parse(req.body);
    const principal = buildAnonymousPrincipal(req);
    const previousToken = parseSessionCookie(req, "member") ?? undefined;

    const result = await loginMemberWithPassword(principal, {
      identifier: body.identifier,
      password: body.password,
      previousSessionToken: previousToken,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    applyHeaders(res, NO_STORE_HEADERS);
    setSessionCookie(res, getMemberCookieName(), result.sessionToken, {
      maxAgeSeconds: body.rememberMe ? 30 * 24 * 60 * 60 : null,
      sameSite: "lax",
    });
    return res.status(200).json({
      accountId: result.accountId,
      fullName: result.fullName,
      csrfToken,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to sign in");
  }
});

authRouter.post("/api/auth/logout", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    await revokeOwnSession(principal, principal.sessionId);
    applyHeaders(res, NO_STORE_HEADERS);
    clearSessionCookie(res, getMemberCookieName(), "lax");
    return res.status(200).json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return res.status(401).json({ error: err.message });
    }
    return res.status(500).json({ error: "Logout failed" });
  }
});

const forgotSchema = z.object({
  email: z.string().email().max(160),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

authRouter.post("/api/auth/forgot-password", async (req, res) => {
  try {
    const body = forgotSchema.parse(req.body);
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website);
    const result = await requestMemberPasswordReset(principal, { email: body.email });

    if (result.resetToken && result.recipientEmail) {
      const env = getEnv();
      const baseOrigin =
        env.NODE_ENV === "production"
          ? env.PUBLIC_ORIGIN.replace(/\/$/, "")
          : env.FRONTEND_ORIGIN.replace(/\/$/, "");
      const resetUrl = `${baseOrigin}/reset-password?token=${encodeURIComponent(result.resetToken)}`;

      const sender = getEmailSender();
      await sender.send({
        to: result.recipientEmail,
        subject: "Reset your Lifepartner24 password",
        text: `We received a request to reset your Lifepartner24 account password.\n\nOpen this link within 30 minutes to set a new password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
      });
    }

    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      message:
        "If an account is registered with that email address, a password reset link has been sent.",
      smtpConfigured: isEmailConfigured(),
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to process password reset request");
  }
});

const resetSchema = z.object({
  token: z.string().min(16).max(256),
  newPassword: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
});

authRouter.post("/api/auth/reset-password", async (req, res) => {
  try {
    const env = getEnv();
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins(), {
      internalProxySecret: env.INTERNAL_PROXY_SECRET,
    });
    if (!originCheck.ok) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(401).json({ error: originCheck.reason });
    }
    const body = resetSchema.parse(req.body);
    const principal = buildAnonymousPrincipal(req);
    await resetMemberPasswordWithToken(principal, body);

    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      ok: true,
      message: "Your password has been updated. You may now sign in.",
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to reset password");
  }
});

authRouter.get("/api/auth/sessions", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: false });
    const sessions = await listOwnSessions(principal);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ sessions });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return res.status(401).json({ error: err.message });
    }
    return res.status(500).json({ error: "Unable to list sessions" });
  }
});

const revokeSchema = z.object({
  sessionId: z.string().min(10).max(64),
});

authRouter.delete("/api/auth/sessions", async (req, res) => {
  try {
    const { principal } = await requireMemberPrincipal(req, { checkCsrf: true });
    const parsed = revokeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request" });
    }
    await revokeOwnSession(principal, parsed.data.sessionId);
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return res.status(401).json({ error: err.message });
    }
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    return res.status(500).json({ error: "Unable to revoke session" });
  }
});
