import { NextResponse } from "next/server";
import { revokeOwnSession, UnauthorizedError } from "@/server/dal";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { clearSessionCookie, MEMBER_COOKIE_NAME } from "@/server/auth/cookies";

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    revokeOwnSession(principal, principal.sessionId);
    const res = NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
    clearSessionCookie(res, MEMBER_COOKIE_NAME, "lax");
    return res;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Logout failed" }, { status: 500 });
  }
}
