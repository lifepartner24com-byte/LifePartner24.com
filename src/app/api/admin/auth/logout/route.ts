import { NextResponse } from "next/server";
import { revokeStaffSession, UnauthorizedError } from "@/server/dal";
import { requireStaffPrincipal } from "@/server/auth/principals";
import { clearSessionCookie, STAFF_COOKIE_NAME } from "@/server/auth/cookies";
import { NO_STORE_HEADERS } from "@/server/auth/http";

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    revokeStaffSession(principal);
    const res = NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    clearSessionCookie(res, STAFF_COOKIE_NAME, "strict");
    return res;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json({ error: "Logout failed" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
