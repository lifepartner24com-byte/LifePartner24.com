import { NextResponse } from "next/server";
import { z } from "zod";
import { resetMemberPasswordWithToken } from "@/server/dal";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { buildAnonymousPrincipal, getAllowedOrigins } from "@/server/auth/principals";
import { verifyOriginAndHost } from "@/server/security/csrf";

const resetSchema = z.object({
  token: z.string().min(16).max(256),
  newPassword: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const originCheck = verifyOriginAndHost(req, getAllowedOrigins());
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.reason }, { status: 401, headers: NO_STORE_HEADERS });
    }
    const body = resetSchema.parse(await req.json());
    const principal = buildAnonymousPrincipal(req);
    await resetMemberPasswordWithToken(principal, body);

    return NextResponse.json(
      { ok: true, message: "Your password has been updated. You may now sign in." },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return handleApiError(err, "Unable to reset password");
  }
}
