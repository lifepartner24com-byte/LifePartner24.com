import type { Request, Response } from "express";
import { ZodError } from "zod";
import { getEnv } from "@/config/env";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "@/dal";
import {
  buildAnonymousPrincipal,
  extractClientIp,
  getAllowedOrigins,
} from "@/auth/principals";
import { verifyOriginAndHost } from "@/security/csrf";
import { logger } from "@/security/logger";
import { verifyTurnstileToken } from "@/services/turnstile";

export const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
} as const;

export function applyHeaders(res: Response, headers: Record<string, string>): void {
  for (const [k, v] of Object.entries(headers)) {
    res.setHeader(k, v);
  }
}

export function handleApiError(
  res: Response,
  err: unknown,
  fallbackMessage: string,
): Response {
  applyHeaders(res, NO_STORE_HEADERS);

  if (err instanceof UnauthorizedError) {
    return res.status(401).json({ error: err.message });
  }
  if (err instanceof ForbiddenError) {
    return res.status(403).json({ error: err.message });
  }
  if (err instanceof NotFoundError) {
    return res.status(404).json({ error: err.message });
  }
  if (err instanceof ConflictError) {
    return res.status(409).json({ error: err.message });
  }
  if (err instanceof ValidationError) {
    return res.status(400).json({ error: err.message });
  }
  if (err instanceof RateLimitError) {
    res.setHeader("Retry-After", String(err.retryAfterSeconds));
    return res.status(429).json({
      error: err.message,
      retryAfterSeconds: err.retryAfterSeconds,
    });
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return res.status(400).json({ error: first?.message || "Invalid input" });
  }

  logger.error(
    { errMessage: err instanceof Error ? err.message : "unknown" },
    fallbackMessage,
  );
  return res.status(500).json({ error: fallbackMessage });
}

export async function verifyPublicFormSecurity(
  req: Request,
  turnstileToken: string | null | undefined,
  honeypotValue?: string | null,
  options?: { requireTurnstile?: boolean },
) {
  if (honeypotValue && honeypotValue.trim().length > 0) {
    throw new ValidationError("Unable to process submission");
  }
  const env = getEnv();
  const originCheck = verifyOriginAndHost(req, getAllowedOrigins(), {
    internalProxySecret: env.INTERNAL_PROXY_SECRET,
  });
  if (!originCheck.ok) {
    throw new UnauthorizedError(originCheck.reason);
  }

  if (options?.requireTurnstile !== false) {
    const ts = await verifyTurnstileToken(turnstileToken, extractClientIp(req));
    if (!ts.success) {
      throw new ValidationError("Please complete the verification challenge and try again.");
    }
  }

  return buildAnonymousPrincipal(req);
}
