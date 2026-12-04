import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { listMemberSuggestions, respondToSuggestion } from "@/server/dal";

export function GET(req: Request): NextResponse {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const url = new URL(req.url);
    const caseId = url.searchParams.get("caseId");
    if (!caseId) {
      return NextResponse.json({ error: "caseId is required" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const items = listMemberSuggestions(principal, caseId);
    return NextResponse.json({ suggestions: items }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load suggestions");
  }
}

const respondSchema = z.object({
  suggestionId: z.string().min(4).max(64),
  interested: z.boolean(),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const body = respondSchema.parse(await req.json());
    const result = respondToSuggestion(principal, body.suggestionId, body.interested);
    return NextResponse.json(result, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to record suggestion response");
  }
}
