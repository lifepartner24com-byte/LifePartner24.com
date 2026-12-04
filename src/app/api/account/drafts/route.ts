import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { deleteIntakeDraft, getLatestIntakeDraft, saveIntakeDraft } from "@/server/dal";

const draftSchema = z.object({
  draftId: z.string().max(64).optional().nullable(),
  profileId: z.string().max(64).optional().nullable(),
  step: z.number().int().min(1).max(6),
  data: z.record(z.string(), z.unknown()),
});

export function GET(req: Request): NextResponse {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const draft = getLatestIntakeDraft(principal);
    return NextResponse.json({ draft }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load draft");
  }
}

export async function PUT(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const body = draftSchema.parse(await req.json());
    const res = saveIntakeDraft(principal, body);
    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to save draft");
  }
}

export async function DELETE(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const { draftId } = z.object({ draftId: z.string().min(4).max(64) }).parse(await req.json());
    deleteIntakeDraft(principal, draftId);
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to delete draft");
  }
}
