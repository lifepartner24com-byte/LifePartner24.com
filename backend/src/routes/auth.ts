import crypto from "node:crypto";
import { Router, type Request } from "express";
import { z } from "zod";
import {
  clearSessionCookie,
  getMemberCookieName,
  parseCookieValue,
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
  completeMobileOtpSetup,
  listOwnSessions,
  loginMemberWithPassword,
  loginOrRegisterMemberWithGoogle,
  NotFoundError,
  registerMemberAccount,
  requestMemberPasswordReset,
  requestMobileLoginOtp,
  resetMemberPasswordWithToken,
  revokeOwnSession,
  UnauthorizedError,
  verifyMobileLoginOtp,
} from "@/dal";
import { deriveCsrfToken, verifyOriginAndHost } from "@/security/csrf";
import { getEmailSender, isEmailConfigured } from "@/services/email";
import { getSmsSender, isSmsConfigured } from "@/services/sms";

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

const otpRequestSchema = z.object({
  phone: z.string().min(10).max(20),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

authRouter.post("/api/auth/otp/request", async (req, res) => {
  try {
    const body = otpRequestSchema.parse(req.body);
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website);
    if (!isSmsConfigured()) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(503).json({
        error:
          "Mobile SMS OTP is not active yet on this server. Please use Continue with Google or your mobile/email password.",
      });
    }

    const result = await requestMobileLoginOtp(principal, { phoneRaw: body.phone });
    await getSmsSender().sendOtp({
      toE164: result.phoneE164,
      code: result.code,
      purpose: "member_mobile_login",
    });

    const env = getEnv();
    const exposeDevOtp = env.NODE_ENV !== "production" && env.SMS_PROVIDER === "console";
    applyHeaders(res, NO_STORE_HEADERS);
    return res.status(200).json({
      requested: true,
      expiresAt: result.expiresAt,
      resendAfterSeconds: result.resendAfterSeconds,
      ...(exposeDevOtp ? { devOtp: result.code } : {}),
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to send mobile OTP");
  }
});

const otpVerifySchema = z.object({
  phone: z.string().min(10).max(20),
  code: z.string().min(4).max(10),
  rememberMe: z.boolean().optional().default(true),
});

authRouter.post("/api/auth/otp/verify", async (req, res) => {
  try {
    const env = getEnv();
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins(), {
      internalProxySecret: env.INTERNAL_PROXY_SECRET,
    });
    if (!originCheck.ok) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(401).json({ error: originCheck.reason });
    }

    const body = otpVerifySchema.parse(req.body);
    const principal = buildAnonymousPrincipal(req);
    const previousToken = parseSessionCookie(req, "member") ?? undefined;
    const result = await verifyMobileLoginOtp(principal, {
      phoneRaw: body.phone,
      code: body.code,
      previousSessionToken: previousToken,
    });

    applyHeaders(res, NO_STORE_HEADERS);
    if (result.status === "signed_in") {
      const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
      setSessionCookie(res, getMemberCookieName(), result.sessionToken, {
        maxAgeSeconds: body.rememberMe ? 30 * 24 * 60 * 60 : null,
        sameSite: "lax",
      });
      return res.status(200).json({
        status: "signed_in",
        accountId: result.accountId,
        fullName: result.fullName,
        csrfToken,
      });
    }

    return res.status(200).json(result);
  } catch (err) {
    return handleApiError(res, err, "Unable to verify OTP");
  }
});

const otpSetupSchema = z.object({
  phone: z.string().min(10).max(20),
  setupToken: z.string().min(16).max(256),
  fullName: z.string().max(100).optional(),
  email: z.string().max(160).optional(),
  password: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
  termsAccepted: z.boolean().optional(),
  rememberMe: z.boolean().optional().default(true),
});

authRouter.post("/api/auth/otp/complete", async (req, res) => {
  try {
    const env = getEnv();
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins(), {
      internalProxySecret: env.INTERNAL_PROXY_SECRET,
    });
    if (!originCheck.ok) {
      applyHeaders(res, NO_STORE_HEADERS);
      return res.status(401).json({ error: originCheck.reason });
    }

    const body = otpSetupSchema.parse(req.body);
    const principal = buildAnonymousPrincipal(req);
    const previousToken = parseSessionCookie(req, "member") ?? undefined;
    const result = await completeMobileOtpSetup(principal, {
      phoneRaw: body.phone,
      setupToken: body.setupToken,
      fullName: body.fullName,
      email: body.email,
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
    return res.status(result.isNewUser ? 201 : 200).json({
      accountId: result.accountId,
      fullName: result.fullName,
      isNewUser: result.isNewUser,
      csrfToken,
    });
  } catch (err) {
    return handleApiError(res, err, "Unable to complete mobile account setup");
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

const GOOGLE_STATE_COOKIE = "lp_google_oauth_state";

function sanitizeNextPath(raw: unknown): string {
  if (typeof raw !== "string") return "/account";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/admin")) {
    return "/account";
  }
  return trimmed;
}

function resolvePublicOriginForRequest(req: Request): string {
  const env = getEnv();
  const allowed = getAllowedOrigins();
  const forwardedHost = req.headers["x-forwarded-host"];
  const hostStr = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  if (hostStr) {
    for (const origin of allowed) {
      try {
        const parsed = new URL(origin);
        if (parsed.host === hostStr.trim()) {
          return parsed.origin;
        }
      } catch {
        // ignore invalid origin entry
      }
    }
  }
  return (env.NODE_ENV === "production" ? env.PUBLIC_ORIGIN : env.FRONTEND_ORIGIN).replace(/\/$/, "");
}

authRouter.get("/api/auth/google", (req, res) => {
  const env = getEnv();
  const origin = resolvePublicOriginForRequest(req);
  const nextPath = sanitizeNextPath(req.query.next);
  const source = req.query.source === "register" ? "/register" : "/login";

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return res.redirect(302, `${origin}${source}?error=google_not_configured`);
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const cookiePayload = JSON.stringify({ state, next: nextPath, source });
  setSessionCookie(res, GOOGLE_STATE_COOKIE, cookiePayload, {
    maxAgeSeconds: 10 * 60,
    sameSite: "lax",
  });

  const redirectUri = `${origin}/api/auth/google/callback`;
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });

  applyHeaders(res, NO_STORE_HEADERS);
  return res.redirect(302, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

authRouter.get("/api/auth/google/callback", async (req, res) => {
  const env = getEnv();
  const origin = resolvePublicOriginForRequest(req);
  const rawStateCookie = parseCookieValue(req, GOOGLE_STATE_COOKIE);
  clearSessionCookie(res, GOOGLE_STATE_COOKIE, "lax");

  let expectedState = "";
  let nextPath = "/account";
  let source: "/login" | "/register" = "/login";
  if (rawStateCookie) {
    try {
      const parsed = JSON.parse(rawStateCookie) as {
        state?: string;
        next?: string;
        source?: string;
      };
      expectedState = parsed.state ?? "";
      nextPath = sanitizeNextPath(parsed.next);
      source = parsed.source === "/register" ? "/register" : "/login";
    } catch {
      expectedState = "";
    }
  }

  if (req.query.error) {
    return res.redirect(302, `${origin}${source}?error=google_cancelled`);
  }

  const code = typeof req.query.code === "string" ? req.query.code : "";
  const returnedState = typeof req.query.state === "string" ? req.query.state : "";

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return res.redirect(302, `${origin}${source}?error=google_not_configured`);
  }
  if (!code || !expectedState || returnedState !== expectedState) {
    return res.redirect(302, `${origin}${source}?error=google_state_invalid`);
  }

  try {
    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      return res.redirect(302, `${origin}${source}?error=google_failed`);
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return res.redirect(302, `${origin}${source}?error=google_failed`);
    }

    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userRes.ok) {
      return res.redirect(302, `${origin}${source}?error=google_failed`);
    }
    const userJson = (await userRes.json()) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!userJson.email || userJson.email_verified === false) {
      return res.redirect(302, `${origin}${source}?error=google_email_unverified`);
    }

    const principal = buildAnonymousPrincipal(req);
    const previousToken = parseSessionCookie(req, "member") ?? undefined;
    const result = await loginOrRegisterMemberWithGoogle(principal, {
      email: userJson.email,
      fullName: userJson.name ?? userJson.email.split("@")[0] ?? "Member",
      previousSessionToken: previousToken,
    });

    applyHeaders(res, NO_STORE_HEADERS);
    setSessionCookie(res, getMemberCookieName(), result.sessionToken, {
      maxAgeSeconds: 30 * 24 * 60 * 60,
      sameSite: "lax",
    });

    const destination = result.needsPhone || result.isNewUser ? "/account/profiles/new" : nextPath;
    return res.redirect(302, `${origin}${destination}`);
  } catch {
    return res.redirect(302, `${origin}${source}?error=google_failed`);
  }
});
