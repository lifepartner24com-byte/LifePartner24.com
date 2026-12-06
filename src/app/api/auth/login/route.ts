import { NextResponse } from "next/server";
import { z } from "zod";
import { loginMemberWithPassword } from "@/server/dal";
import {
  MEMBER_COOKIE_NAME,
  parseCookieValue,
  setSessionCookie,
} from "@/server/auth/cookies";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { buildAnonymousPrincipal, getAllowedOrigins } from "@/server/auth/principals";
import { deriveCsrfToken, verifyOriginAndHost } from "@/server/security/csrf";

const loginSchema = z.object({
  identifier: z.string().min(3).max(160),
  password: z.string().min(1).max(128),
  rememberMe: z.boolean().optional().default(false),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins());
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const raw = await req.text();
    if (raw.length > 8 * 1024) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413, headers: NO_STORE_HEADERS });
    }
    const body = loginSchema.parse(JSON.parse(raw));
    const principal = buildAnonymousPrincipal(req);
    const previousToken = parseCookieValue(req, MEMBER_COOKIE_NAME) ?? undefined;

    const result = await loginMemberWithPassword(principal, {
      identifier: body.identifier,
      password: body.password,
      previousSessionToken: previousToken,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    const res = NextResponse.json(
      {
        accountId: result.accountId,
        fullName: result.fullName,
        csrfToken,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );

    setSessionCookie(res, MEMBER_COOKIE_NAME, result.sessionToken, {
      maxAgeSeconds: body.rememberMe ? 30 * 24 * 60 * 60 : null,
      sameSite: "lax",
    });
    return res;
  } catch (err) {
    return handleApiError(err, "Unable to sign in");
  }
}
