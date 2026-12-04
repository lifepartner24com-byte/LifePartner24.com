import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import { approveAndSendSuggestion, findAndRankMatches } from "@/server/dal";

export async function GET(
  req: Request,
  context: { params: Promise<{ caseId: string }> },
): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const { caseId } = await context.params;
    const candidates = findAndRankMatches(principal, caseId);
    return NextResponse.json({ candidates }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to run matching");
  }
}

const approveSchema = z.object({
  candidateProfileId: z.string().min(4).max(64),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ caseId: string }> },
): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const { caseId } = await context.params;
    const body = approveSchema.parse(await req.json());

    // Recompute candidate server-side so client cannot forge score or non-eligible candidate
    const candidates = findAndRankMatches(principal, caseId);
    const match = candidates.find(
      (c) => c.candidateProfileId === body.candidateProfileId,
    );
    if (!match) {
      return NextResponse.json(
        { error: "Selected candidate is not currently eligible for matching" },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    const res = approveAndSendSuggestion(principal, {
      caseId,
      candidate: match,
    });
    return NextResponse.json(res, { status: 201, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to approve match suggestion");
  }
}
