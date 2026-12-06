import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import { listStaffContactMessages, updateStaffContactMessage } from "@/server/dal";

const updateSchema = z.object({
  messageId: z.string().min(4).max(64),
  status: z.enum(["new", "contacted", "quoted", "won", "lost", "closed"]),
  notes: z.string().max(1000).optional().nullable(),
});

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const messages = listStaffContactMessages(principal);
    return NextResponse.json({ messages }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load contact messages");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = updateSchema.parse(await req.json());
    updateStaffContactMessage(principal, body.messageId, {
      status: body.status,
      notes: body.notes,
    });
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to update contact message");
  }
}
