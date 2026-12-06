import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import {
  listStaffIntroductionsQueue,
  markIntroductionDetailsShared,
  scheduleMeeting,
} from "@/server/dal";

const introActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("share_details"),
    introductionId: z.string().min(4).max(64),
    aConsentId: z.string().min(4).max(64),
    bConsentId: z.string().min(4).max(64),
  }),
  z.object({
    action: z.literal("schedule_meeting"),
    introductionId: z.string().min(4).max(64),
    scheduledAt: z.number().int().positive(),
    mode: z.enum(["office", "other_venue", "video", "phone"]),
    locationNote: z.string().max(400).optional().nullable(),
  }),
]);

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const items = listStaffIntroductionsQueue(principal);
    return NextResponse.json({ introductions: items }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load introductions");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = introActionSchema.parse(await req.json());

    if (body.action === "share_details") {
      markIntroductionDetailsShared(principal, body);
      return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    }

    const res = scheduleMeeting(principal, body);
    return NextResponse.json(res, { status: 201, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to update introduction");
  }
}
