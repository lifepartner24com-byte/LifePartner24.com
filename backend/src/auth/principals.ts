import type { Request } from "express";
import { getEnv } from "@/config/env";
import {
  lookupMemberSession,
  lookupStaffSession,
  UnauthorizedError,
  type AnonymousPrincipal,
  type MemberPrincipal,
  type StaffPrincipal,
} from "@/dal";
import { verifyCsrfToken, verifyOriginAndHost } from "@/security/csrf";
import { generateId, hmacKeyedHash } from "@/services/crypto";
import { parseSessionCookie } from "./cookies";

function getHeaderStr(req: Request, name: string): string | null {
  const v = req.headers[name.toLowerCase()];
  if (Array.isArray(v)) return v[0] ?? null;
  return typeof v === "string" ? v : null;
}

export function extractClientIp(req: Request): string {
  const cfIp = getHeaderStr(req, "cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const xff = getHeaderStr(req, "x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return req.ip || "127.0.0.1";
}

export function summarizeUserAgent(req: Request): string {
  const ua = getHeaderStr(req, "user-agent") ?? "";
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
  const requestId = getHeaderStr(req, "x-lp-request-id") ?? generateId();
  const ipHash = hmacKeyedHash(env.HMAC_PEPPER, extractClientIp(req));
  return {
    kind: "anonymous",
    requestId,
    ipHash,
    uaSummary: summarizeUserAgent(req),
  };
}

export function getAllowedOrigins(): string[] {
  const env = getEnv();
  const list = [
    env.PUBLIC_ORIGIN,
    env.DESK_ORIGIN,
    env.FRONTEND_ORIGIN,
    `http://127.0.0.1:${env.APP_PORT}`,
    `http://localhost:${env.APP_PORT}`,
    "http://127.0.0.1:3000",
    "http://localhost:3000",
  ];
  return [...new Set(list)];
}

export async function requireMemberPrincipal(
  req: Request,
  options: { checkCsrf?: boolean } = {},
): Promise<{ principal: MemberPrincipal; csrfSecret: Buffer }> {
  const env = getEnv();
  const anon = buildAnonymousPrincipal(req);
  const rawToken = parseSessionCookie(req, "member");
  if (!rawToken) {
    throw new UnauthorizedError("User authentication required");
  }

  const found = await lookupMemberSession(anon, rawToken);
  if (!found) {
    throw new UnauthorizedError("Session expired or invalid");
  }

  if (options.checkCsrf ?? req.method !== "GET") {
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins(), {
      internalProxySecret: env.INTERNAL_PROXY_SECRET,
    });
    if (!originCheck.ok) {
      throw new UnauthorizedError(originCheck.reason);
    }
    const providedCsrf = getHeaderStr(req, "x-csrf-token");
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
  const rawToken = parseSessionCookie(req, "staff");
  if (!rawToken) {
    throw new UnauthorizedError("Administrator authentication required");
  }

  const found = await lookupStaffSession(anon, rawToken);
  if (!found) {
    throw new UnauthorizedError("Administrator session expired or invalid");
  }

  if (options.checkCsrf ?? req.method !== "GET") {
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins(), {
      internalProxySecret: env.INTERNAL_PROXY_SECRET,
    });
    if (!originCheck.ok) {
      throw new UnauthorizedError(originCheck.reason);
    }
    const providedCsrf = getHeaderStr(req, "x-csrf-token");
    if (!verifyCsrfToken(found.csrfSecret, found.principal.sessionId, providedCsrf)) {
      throw new UnauthorizedError("Invalid CSRF token");
    }
  }

  return found;
}
