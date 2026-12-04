import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ForbiddenError,
  UnauthorizedError,
  verifyOtpAndCreateSession,
} from "@/server/dal";
import { buildAnonymousPrincipal } from "@/server/auth/principals";
import {
  MEMBER_COOKIE_NAME,
  parseCookieValue,
  setSessionCookie,
} from "@/server/auth/cookies";
import { deriveCsrfToken } from "@/server/security/csrf";
import { logger } from "@/server/security/logger";

const verifyOtpSchema = z.object({
  challengeId: z.string().min(10).max(64),
  phone: z.string().min(10).max(20),
  code: z.string().regex(/^\d{6}$/),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const rawText = await req.text();
    if (rawText.length > 8 * 1024) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    const parsed = verifyOtpSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid OTP input" }, { status: 400 });
    }

    const principal = buildAnonymousPrincipal(req);
    const previousToken = parseCookieValue(req, MEMBER_COOKIE_NAME) ?? undefined;
    const result = verifyOtpAndCreateSession(principal, {
      challengeId: parsed.data.challengeId,
      phoneRaw: parsed.data.phone,
      code: parsed.data.code,
      previousSessionToken: previousToken,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    const res = NextResponse.json(
      {
        accountId: result.accountId,
        isNewAccount: result.isNewAccount,
        csrfToken,
      },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );

    setSessionCookie(res, MEMBER_COOKIE_NAME, result.sessionToken, {
      maxAgeSeconds: 30 * 24 * 60 * 60,
      sameSite: "lax",
    });
    return res;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    logger.error({ err, msg: "OTP verify error" });
    return NextResponse.json({ error: "Unable to verify OTP" }, { status: 500 });
  }
}
