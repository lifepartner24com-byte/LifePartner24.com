import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import { listStaffMeetingsQueue, recordMeetingOutcome } from "@/server/dal";

const outcomeSchema = z.object({
  meetingId: z.string().min(4).max(64),
  aOutcome: z.enum(["proceeding", "not_proceeding", "undecided"]),
  bOutcome: z.enum(["proceeding", "not_proceeding", "undecided"]),
  outcomeNotes: z.string().max(1000).optional().nullable(),
});

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const items = listStaffMeetingsQueue(principal);
    return NextResponse.json({ meetings: items }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load meetings");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = outcomeSchema.parse(await req.json());
    const res = recordMeetingOutcome(principal, body);
    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to record meeting outcome");
  }
}
