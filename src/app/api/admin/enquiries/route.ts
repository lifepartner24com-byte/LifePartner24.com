import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import { listStaffEnquiries, updateStaffEnquiry } from "@/server/dal";

const updateSchema = z.object({
  enquiryId: z.string().min(4).max(64),
  status: z.enum(["new", "contacted", "quoted", "won", "lost", "closed"]),
  notes: z.string().max(1000).optional().nullable(),
});

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const enquiries = listStaffEnquiries(principal);
    return NextResponse.json({ enquiries }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load event enquiries");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = updateSchema.parse(await req.json());
    updateStaffEnquiry(principal, body.enquiryId, {
      status: body.status,
      notes: body.notes,
    });
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to update event enquiry");
  }
}
