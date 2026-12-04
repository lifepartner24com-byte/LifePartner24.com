import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import {
  listModerationAndFlagsQueue,
  moderateMediaItem,
  resolveFlagStatus,
} from "@/server/dal";

const reviewActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("moderate"),
    kind: z.enum(["photo", "document"]),
    itemId: z.string().min(4).max(64),
    decision: z.enum(["approved", "rejected"]),
    rejectionReason: z.string().max(400).optional().nullable(),
  }),
  z.object({
    action: z.literal("resolve_flag"),
    kind: z.enum(["duplicate", "risk"]),
    flagId: z.string().min(4).max(64),
    status: z.enum(["dismissed", "confirmed", "resolved"]),
  }),
]);

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const data = listModerationAndFlagsQueue(principal);
    return NextResponse.json(data, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load review queue");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = reviewActionSchema.parse(await req.json());

    if (body.action === "moderate") {
      moderateMediaItem(principal, {
        kind: body.kind,
        itemId: body.itemId,
        decision: body.decision,
        rejectionReason: body.rejectionReason,
      });
      return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    }

    resolveFlagStatus(principal, {
      kind: body.kind,
      flagId: body.flagId,
      status: body.status,
    });
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to submit moderation action");
  }
}
