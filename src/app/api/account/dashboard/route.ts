import { NextResponse } from "next/server";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { getMemberDashboard } from "@/server/dal";

export function GET(req: Request): NextResponse {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const summary = getMemberDashboard(principal);
    return NextResponse.json(summary, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load member dashboard");
  }
}
