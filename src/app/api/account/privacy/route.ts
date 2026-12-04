import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { createMemberPrivacyRequest, listMemberPrivacyRequests } from "@/server/dal";

export function GET(req: Request): NextResponse {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const requests = listMemberPrivacyRequests(principal);
    return NextResponse.json({ requests }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to list privacy requests");
  }
}

const privacySchema = z.object({
  kind: z.enum(["export", "correction", "delete_profile", "delete_account"]),
  profileId: z.string().max(64).optional().nullable(),
  details: z.string().max(1500).optional().nullable(),
  confirmationText: z.string().max(40).optional().nullable(),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const body = privacySchema.parse(await req.json());
    const result = createMemberPrivacyRequest(principal, body);
    return NextResponse.json(result, { status: 201, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to create privacy request");
  }
}
