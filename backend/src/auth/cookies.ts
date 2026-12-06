import type { Request, Response } from "express";
import { getEnv } from "@/config/env";

export const MEMBER_COOKIE_NAME = "__Host-lp_sid";
export const MEMBER_DEV_COOKIE_NAME = "lp_sid";
export const STAFF_COOKIE_NAME = "__Host-lp_staff";
export const STAFF_DEV_COOKIE_NAME = "lp_staff";
export const STAFF_PRE_MFA_COOKIE_NAME = "__Host-lp_staff_premfa";

function shouldUseSecureCookie(): boolean {
  const env = getEnv();
  return env.NODE_ENV === "production" || env.PUBLIC_ORIGIN.startsWith("https://");
}

export function getMemberCookieName(): string {
  return shouldUseSecureCookie() ? MEMBER_COOKIE_NAME : MEMBER_DEV_COOKIE_NAME;
}

export function getStaffCookieName(): string {
  return shouldUseSecureCookie() ? STAFF_COOKIE_NAME : STAFF_DEV_COOKIE_NAME;
}

export function setSessionCookie(
  res: Response,
  name: string,
  value: string,
  options: { maxAgeSeconds: number | null; sameSite: "lax" | "strict" },
): void {
  const secure = shouldUseSecureCookie();
  // Browsers reject `__Host-` cookies if `Secure` is false; enforce secure-only prefix.
  const effectiveName =
    !secure && name.startsWith("__Host-") ? name.slice("__Host-".length) : name;

  res.cookie(effectiveName, value, {
    httpOnly: true,
    secure,
    sameSite: options.sameSite,
    path: "/",
    ...(options.maxAgeSeconds === null ? {} : { maxAge: options.maxAgeSeconds * 1000 }),
  });
}

export function clearSessionCookie(
  res: Response,
  name: string,
  sameSite: "lax" | "strict" = "lax",
): void {
  const secure = shouldUseSecureCookie();
  const effectiveName =
    !secure && name.startsWith("__Host-") ? name.slice("__Host-".length) : name;

  res.clearCookie(effectiveName, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
  });
}

export function parseCookieValue(req: Pick<Request, "headers">, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function parseSessionCookie(
  req: Pick<Request, "headers">,
  kind: "member" | "staff",
): string | null {
  if (kind === "member") {
    return (
      parseCookieValue(req, MEMBER_COOKIE_NAME) ??
      parseCookieValue(req, MEMBER_DEV_COOKIE_NAME)
    );
  }
  return (
    parseCookieValue(req, STAFF_COOKIE_NAME) ??
    parseCookieValue(req, STAFF_DEV_COOKIE_NAME)
  );
}
