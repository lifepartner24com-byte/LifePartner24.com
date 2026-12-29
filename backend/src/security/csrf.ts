import crypto from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { timingSafeEqualBuffers, timingSafeEqualStrings } from "@/services/crypto";

export interface HeaderLikeRequest {
  method: string;
  headers: Headers | IncomingHttpHeaders;
}

function getHeader(req: HeaderLikeRequest, name: string): string | null {
  if (req.headers instanceof Headers) {
    return req.headers.get(name);
  }
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0] ?? null;
  return typeof val === "string" ? val : null;
}

export function verifyOriginAndHost(
  req: HeaderLikeRequest,
  allowedOrigins: string[],
  options?: { internalProxySecret?: string },
): { ok: true } | { ok: false; reason: string } {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  const origin = getHeader(req, "origin");
  if (!origin) {
    return { ok: false, reason: "Missing Origin header on state-changing request" };
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return { ok: false, reason: "Malformed Origin header" };
  }

  const normalizedAllowed = new Set<string>();
  for (const o of allowedOrigins) {
    try {
      const u = new URL(o);
      normalizedAllowed.add(u.origin.toLowerCase());
      if (u.hostname.startsWith("www.")) {
        normalizedAllowed.add(`${u.protocol}//${u.hostname.slice(4)}${u.port ? `:${u.port}` : ""}`.toLowerCase());
      } else if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") {
        normalizedAllowed.add(`${u.protocol}//www.${u.hostname}${u.port ? `:${u.port}` : ""}`.toLowerCase());
      }
    } catch {
      // ignore invalid entries
    }
  }

  if (!normalizedAllowed.has(parsedOrigin.origin.toLowerCase())) {
    return { ok: false, reason: "Origin not allowlisted" };
  }

  // When proxied by Next.js (Vercel -> Render), Host is the backend host while
  // x-forwarded-host carries the browser-facing host.
  const proxySecret = getHeader(req, "x-lp-proxy-secret");
  const expectedSecret = options?.internalProxySecret?.trim();
  const trustedProxy =
    Boolean(expectedSecret && proxySecret && timingSafeEqualStrings(proxySecret, expectedSecret));

  const forwardedHost = getHeader(req, "x-forwarded-host")?.split(",")[0]?.trim() ?? null;
  const host =
    trustedProxy || !expectedSecret
      ? (forwardedHost ?? getHeader(req, "host"))
      : getHeader(req, "host");

  if (host && !trustedProxy) {
    // Only enforce exact host equality when not using a distinct backend origin
    const hostMatchesOrigin = parsedOrigin.host.toLowerCase() === host.toLowerCase();
    const isLocalProxy =
      (parsedOrigin.hostname === "127.0.0.1" || parsedOrigin.hostname === "localhost") &&
      (host.startsWith("127.0.0.1:") || host.startsWith("localhost:"));
    if (!hostMatchesOrigin && !isLocalProxy) {
      // Also allow if forwardedHost is absent only when Origin matches an explicitly configured frontend origin
      const rawHost = getHeader(req, "host")?.toLowerCase();
      if (rawHost === host.toLowerCase() && !forwardedHost) {
        return { ok: false, reason: "Origin host does not match Host header" };
      }
      return { ok: false, reason: "Origin host does not match Host header" };
    }
  } else if (trustedProxy && forwardedHost) {
    if (parsedOrigin.host.toLowerCase() !== forwardedHost.toLowerCase()) {
      return { ok: false, reason: "Origin host does not match forwarded Host header" };
    }
  }

  return { ok: true };
}

export function deriveCsrfToken(csrfSecret: Buffer, sessionId: string): string {
  return crypto
    .createHmac("sha256", csrfSecret)
    .update(sessionId, "utf8")
    .digest("base64url");
}

export function verifyCsrfToken(
  csrfSecret: Buffer,
  sessionId: string,
  providedToken: string | null | undefined,
): boolean {
  if (!providedToken) return false;
  const expected = deriveCsrfToken(csrfSecret, sessionId);
  return timingSafeEqualBuffers(
    Buffer.from(expected, "utf8"),
    Buffer.from(providedToken, "utf8"),
  );
}
