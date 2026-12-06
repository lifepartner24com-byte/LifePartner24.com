import { NextResponse } from "next/server";
import { z } from "zod";
import { registerMemberAccount } from "@/server/dal";
import {
  MEMBER_COOKIE_NAME,
  parseCookieValue,
  setSessionCookie,
} from "@/server/auth/cookies";
import { handleApiError, NO_STORE_HEADERS, verifyPublicFormSecurity } from "@/server/auth/http";
import { deriveCsrfToken } from "@/server/security/csrf";

const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email().max(160),
  phone: z.string().min(10).max(20),
  password: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
  termsAccepted: z.literal(true),
  rememberMe: z.boolean().optional().default(true),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const raw = await req.text();
    if (raw.length > 16 * 1024) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413, headers: NO_STORE_HEADERS });
    }
    const body = registerSchema.parse(JSON.parse(raw));
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website);
    const previousToken = parseCookieValue(req, MEMBER_COOKIE_NAME) ?? undefined;

    const result = await registerMemberAccount(principal, {
      fullName: body.fullName,
      email: body.email,
      phoneRaw: body.phone,
      password: body.password,
      confirmPassword: body.confirmPassword,
      termsAccepted: body.termsAccepted,
      previousSessionToken: previousToken,
    });

    const csrfToken = deriveCsrfToken(result.csrfSecret, result.sessionId);
    const res = NextResponse.json(
      {
        accountId: result.accountId,
        fullName: result.fullName,
        csrfToken,
      },
      { status: 201, headers: NO_STORE_HEADERS },
    );

    setSessionCookie(res, MEMBER_COOKIE_NAME, result.sessionToken, {
      maxAgeSeconds: body.rememberMe ? 30 * 24 * 60 * 60 : null,
      sameSite: "lax",
    });
    return res;
  } catch (err) {
    return handleApiError(err, "Unable to complete registration");
  }
}
