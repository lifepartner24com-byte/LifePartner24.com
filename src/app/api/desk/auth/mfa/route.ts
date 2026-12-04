import { NextResponse } from "next/server";
import { z } from "zod";
import {
  UnauthorizedError,
  verifyStaffTotpOrRecovery,
} from "@/server/dal";
import { verifyCloudflareAccessJwt } from "@/server/auth/accessJwt";
import { buildAnonymousPrincipal } from "@/server/auth/principals";
import {
  clearSessionCookie,
  parseCookieValue,
  setSessionCookie,
  STAFF_COOKIE_NAME,
  STAFF_PRE_MFA_COOKIE_NAME,
} from "@/server/auth/cookies";
import { deriveCsrfToken } from "@/server/security/csrf";
import { logger } from "@/server/security/logger";

const mfaSchema = z.object({
  code: z.string().min(6).max(20),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    await verifyCloudflareAccessJwt(req);
    const preMfaToken = parseCookieValue(req, STAFF_PRE_MFA_COOKIE_NAME);
    if (!preMfaToken) {
      return NextResponse.json({ error: "MFA session missing" }, { status: 401 });
    }

    const rawText = await req.text();
    if (rawText.length > 4 * 1024) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    const parsed = mfaSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid code format" }, { status: 400 });
    }

    const principal = buildAnonymousPrincipal(req);
    const result = await verifyStaffTotpOrRecovery(principal, {
      preMfaToken,
      code: parsed.data.code,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    const res = NextResponse.json(
      {
        staffId: result.staffPrincipal.staffId,
        displayName: result.staffPrincipal.displayName,
        roles: result.staffPrincipal.roles,
        afterHours: result.afterHours,
        csrfToken,
      },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );

    clearSessionCookie(res, STAFF_PRE_MFA_COOKIE_NAME, "strict");
    setSessionCookie(res, STAFF_COOKIE_NAME, result.sessionToken, {
      maxAgeSeconds: 10 * 60 * 60,
      sameSite: "strict",
    });
    return res;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    logger.error({ err, msg: "Staff MFA error" });
    return NextResponse.json({ error: "MFA verification failed" }, { status: 500 });
  }
}
