import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getEnv } from "@/server/config/env";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "@/server/dal";
import { buildAnonymousPrincipal, extractClientIp } from "@/server/auth/principals";
import { verifyOriginAndHost } from "@/server/security/csrf";
import { logger } from "@/server/security/logger";
import { verifyTurnstileToken } from "@/server/services/turnstile";

export const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
} as const;

export function handleApiError(err: unknown, fallbackMessage: string): NextResponse {
  if (err instanceof UnauthorizedError) {
    return NextResponse.json({ error: err.message }, { status: 401, headers: NO_STORE_HEADERS });
  }
  if (err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: 403, headers: NO_STORE_HEADERS });
  }
  if (err instanceof NotFoundError) {
    return NextResponse.json({ error: err.message }, { status: 404, headers: NO_STORE_HEADERS });
  }
  if (err instanceof ConflictError) {
    return NextResponse.json({ error: err.message }, { status: 409, headers: NO_STORE_HEADERS });
  }
  if (err instanceof ValidationError) {
    return NextResponse.json({ error: err.message }, { status: 400, headers: NO_STORE_HEADERS });
  }
  if (err instanceof RateLimitError) {
    return NextResponse.json(
      { error: err.message, retryAfterSeconds: err.retryAfterSeconds },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(err.retryAfterSeconds),
        },
      },
    );
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return NextResponse.json(
      { error: first?.message || "Invalid input" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  logger.error(
    { errMessage: err instanceof Error ? err.message : "unknown" },
    fallbackMessage,
  );
  return NextResponse.json({ error: fallbackMessage }, { status: 500, headers: NO_STORE_HEADERS });
}

export async function verifyPublicFormSecurity(
  req: Request,
  turnstileToken: string | null | undefined,
  honeypotValue?: string | null,
) {
  if (honeypotValue && honeypotValue.trim().length > 0) {
    throw new ValidationError("Unable to process submission");
  }
  const env = getEnv();
  const originCheck = verifyOriginAndHost(req, [
    env.PUBLIC_ORIGIN,
    `http://127.0.0.1:${env.APP_PORT}`,
    `http://localhost:${env.APP_PORT}`,
  ]);
  if (!originCheck.ok) {
    throw new UnauthorizedError(originCheck.reason);
  }

  const ts = await verifyTurnstileToken(turnstileToken, extractClientIp(req));
  if (!ts.success) {
    throw new ValidationError("Please complete the verification challenge and try again.");
  }

  return buildAnonymousPrincipal(req);
}
