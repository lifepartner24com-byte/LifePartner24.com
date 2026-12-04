import { getEnv } from "@/server/config/env";
import {
  lookupMemberSession,
  lookupStaffSession,
  UnauthorizedError,
  type AnonymousPrincipal,
  type MemberPrincipal,
  type StaffPrincipal,
} from "@/server/dal";
import { verifyCsrfToken, verifyOriginAndHost } from "@/server/security/csrf";
import { generateId, hmacKeyedHash } from "@/server/services/crypto";
import { verifyCloudflareAccessJwt } from "./accessJwt";
import {
  MEMBER_COOKIE_NAME,
  parseCookieValue,
  STAFF_COOKIE_NAME,
} from "./cookies";

export function extractClientIp(req: Request): string {
  // Trust CF-Connecting-IP only because origin listens on 127.0.0.1 via cloudflared
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return "127.0.0.1";
}

export function summarizeUserAgent(req: Request): string {
  const ua = req.headers.get("user-agent") ?? "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "Device";
  return `${browser} on ${os}`;
}

export function buildAnonymousPrincipal(req: Request): AnonymousPrincipal {
  const env = getEnv();
  const requestId = req.headers.get("x-lp-request-id") ?? generateId();
  const ipHash = hmacKeyedHash(env.HMAC_PEPPER, extractClientIp(req));
  return {
    kind: "anonymous",
    requestId,
    ipHash,
    uaSummary: summarizeUserAgent(req),
  };
}

export function requireMemberPrincipal(
  req: Request,
  options: { checkCsrf?: boolean } = {},
): { principal: MemberPrincipal; csrfSecret: Buffer } {
  const env = getEnv();
  const anon = buildAnonymousPrincipal(req);
  const rawToken = parseCookieValue(req, MEMBER_COOKIE_NAME);
  if (!rawToken) {
    throw new UnauthorizedError("Member authentication required");
  }

  const found = lookupMemberSession(anon, rawToken);
  if (!found) {
    throw new UnauthorizedError("Session expired or invalid");
  }

  if (options.checkCsrf ?? req.method !== "GET") {
    const originCheck = verifyOriginAndHost(req, [env.PUBLIC_ORIGIN, `http://127.0.0.1:${env.APP_PORT}`, `http://localhost:${env.APP_PORT}`]);
    if (!originCheck.ok) {
      throw new UnauthorizedError(originCheck.reason);
    }
    const providedCsrf = req.headers.get("x-csrf-token");
    if (!verifyCsrfToken(found.csrfSecret, found.principal.sessionId, providedCsrf)) {
      throw new UnauthorizedError("Invalid CSRF token");
    }
  }

  return found;
}

export async function requireStaffPrincipal(
  req: Request,
  options: { checkCsrf?: boolean } = {},
): Promise<{ principal: StaffPrincipal; csrfSecret: Buffer }> {
  const env = getEnv();
  const anon = buildAnonymousPrincipal(req);
  const accessIdentity = await verifyCloudflareAccessJwt(req);

  const rawToken = parseCookieValue(req, STAFF_COOKIE_NAME);
  if (!rawToken) {
    throw new UnauthorizedError("Staff authentication required");
  }

  const found = lookupStaffSession(anon, rawToken, {
    expectedAccessSub: accessIdentity.sub,
  });
  if (!found) {
    throw new UnauthorizedError("Staff session expired or invalid");
  }

  if (options.checkCsrf ?? req.method !== "GET") {
    const originCheck = verifyOriginAndHost(req, [env.DESK_ORIGIN, `http://127.0.0.1:${env.APP_PORT}`, `http://localhost:${env.APP_PORT}`]);
    if (!originCheck.ok) {
      throw new UnauthorizedError(originCheck.reason);
    }
    const providedCsrf = req.headers.get("x-csrf-token");
    if (!verifyCsrfToken(found.csrfSecret, found.principal.sessionId, providedCsrf)) {
      throw new UnauthorizedError("Invalid CSRF token");
    }
  }

  return found;
}
