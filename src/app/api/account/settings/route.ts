import { NextResponse } from "next/server";
import { z } from "zod";
import { getOwnAccountSummary, updateOwnAccountSettings } from "@/server/dal";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";

const settingsSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  preferredLanguage: z.enum(["en", "te", "hi"]).optional(),
});

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const summary = getOwnAccountSummary(principal);
    return NextResponse.json(summary, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load account settings");
  }
}

export async function PATCH(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const body = settingsSchema.parse(await req.json());
    const res = updateOwnAccountSettings(principal, body);
    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to update account settings");
  }
}
