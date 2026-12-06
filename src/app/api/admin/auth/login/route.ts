import { NextResponse } from "next/server";
import { z } from "zod";
import { loginAdminWithPassword } from "@/server/dal";
import {
  parseCookieValue,
  setSessionCookie,
  STAFF_COOKIE_NAME,
} from "@/server/auth/cookies";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { buildAnonymousPrincipal, getAllowedOrigins } from "@/server/auth/principals";
import { deriveCsrfToken, verifyOriginAndHost } from "@/server/security/csrf";

const loginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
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
    const previousToken = parseCookieValue(req, STAFF_COOKIE_NAME) ?? undefined;

    const result = await loginAdminWithPassword(principal, {
      email: body.email,
      password: body.password,
      previousSessionToken: previousToken,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    const res = NextResponse.json(
      {
        adminId: result.adminPrincipal.staffId,
        displayName: result.adminPrincipal.displayName,
        csrfToken,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );

    setSessionCookie(res, STAFF_COOKIE_NAME, result.sessionToken, {
      maxAgeSeconds: 12 * 60 * 60,
      sameSite: "strict",
    });
    return res;
  } catch (err) {
    return handleApiError(err, "Authentication failed");
  }
}
