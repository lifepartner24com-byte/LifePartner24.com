import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { buildAnonymousPrincipal, requireMemberPrincipal } from "@/server/auth/principals";
import { confirmEmailVerificationToken, requestAccountEmailVerification } from "@/server/dal";

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const { email } = z.object({ email: z.string().email().max(160) }).parse(await req.json());
    const result = requestAccountEmailVerification(principal, email);
    return NextResponse.json(
      {
        requested: true,
        expiresAt: result.expiresAt,
        // Returned in non-production for dev testing; production delivers via email provider
        devVerificationUrl:
          process.env.NODE_ENV !== "production"
            ? `/api/account/email/verify?token=${encodeURIComponent(result.verificationToken)}`
            : undefined,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return handleApiError(err, "Unable to start email verification");
  }
}

export function GET(req: Request): NextResponse {
  try {
    const url = new URL(req.url);
    const token = url.searchParams.get("token");
    if (!token) {
      return NextResponse.json({ error: "Missing verification token" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const principal = buildAnonymousPrincipal(req);
    const res = confirmEmailVerificationToken(principal, token);
    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to verify email");
  }
}
