import crypto from "node:crypto";
import { timingSafeEqualBuffers } from "@/server/services/crypto";

export function verifyOriginAndHost(
  req: Request,
  allowedOrigins: string[],
): { ok: true } | { ok: false; reason: string } {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin) {
    return { ok: false, reason: "Missing Origin header on state-changing request" };
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return { ok: false, reason: "Malformed Origin header" };
  }

  const normalizedAllowed = new Set(
    allowedOrigins.map((o) => {
      const u = new URL(o);
      return u.origin.toLowerCase();
    }),
  );

  if (!normalizedAllowed.has(parsedOrigin.origin.toLowerCase())) {
    return { ok: false, reason: "Origin not allowlisted" };
  }

  if (host && parsedOrigin.host.toLowerCase() !== host.toLowerCase()) {
    return { ok: false, reason: "Origin host does not match Host header" };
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
