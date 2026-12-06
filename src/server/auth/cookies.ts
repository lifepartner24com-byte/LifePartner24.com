import type { NextResponse } from "next/server";
import { getEnv } from "@/server/config/env";

export const MEMBER_COOKIE_NAME = "__Host-lp_sid";
export const STAFF_COOKIE_NAME = "__Host-lp_staff";
export const STAFF_PRE_MFA_COOKIE_NAME = "__Host-lp_staff_premfa";

function shouldUseSecureCookie(): boolean {
  const env = getEnv();
  // __Host- prefix requires Secure; in local non-HTTPS dev we still set Secure unless explicitly HTTP dev
  return env.NODE_ENV === "production" || env.PUBLIC_ORIGIN.startsWith("https://");
}

export function setSessionCookie(
  res: NextResponse,
  name: string,
  value: string,
  options: { maxAgeSeconds: number | null; sameSite: "lax" | "strict" },
): void {
  res.cookies.set(name, value, {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: options.sameSite,
    path: "/",
    // null => browser-session cookie (used when "Remember me" is unchecked)
    ...(options.maxAgeSeconds === null ? {} : { maxAge: options.maxAgeSeconds }),
  });
}

export function clearSessionCookie(
  res: NextResponse,
  name: string,
  sameSite: "lax" | "strict" = "lax",
): void {
  res.cookies.set(name, "", {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite,
    path: "/",
    maxAge: 0,
  });
}

export function parseCookieValue(req: Request, name: string): string | null {
  const cookieHeader = req.headers.get("cookie");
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
