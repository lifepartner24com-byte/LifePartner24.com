import { NextResponse } from "next/server";
import { z } from "zod";
import {
  loginStaffPassword,
  RateLimitError,
  UnauthorizedError,
} from "@/server/dal";
import { verifyCloudflareAccessJwt } from "@/server/auth/accessJwt";
import { buildAnonymousPrincipal } from "@/server/auth/principals";
import {
  setSessionCookie,
  STAFF_PRE_MFA_COOKIE_NAME,
} from "@/server/auth/cookies";
import { deriveCsrfToken } from "@/server/security/csrf";
import { logger } from "@/server/security/logger";

const loginSchema = z.object({
  username: z.string().min(1).max(60),
  password: z.string().min(1).max(128),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const access = await verifyCloudflareAccessJwt(req);
    const rawText = await req.text();
    if (rawText.length > 8 * 1024) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    const parsed = loginSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const principal = buildAnonymousPrincipal(req);
    const result = await loginStaffPassword(principal, {
      username: parsed.data.username,
      password: parsed.data.password,
      accessJwtSub: access.sub,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    const res = NextResponse.json(
      { mfaRequired: true, csrfToken },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );

    setSessionCookie(res, STAFF_PRE_MFA_COOKIE_NAME, result.preMfaToken, {
      maxAgeSeconds: 5 * 60,
      sameSite: "strict",
    });
    return res;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }
    if (err instanceof RateLimitError) {
      return NextResponse.json(
        { error: "Invalid credentials" },
        {
          status: 429,
          headers: { "Retry-After": String(err.retryAfterSeconds) },
        },
      );
    }
    logger.error({ err, msg: "Staff login error" });
    return NextResponse.json({ error: "Authentication failed" }, { status: 500 });
  }
}
