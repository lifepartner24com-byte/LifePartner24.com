import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import {
  getStaffQueueOverview,
  selfAssignCase,
  type StaffQueueTab,
} from "@/server/dal";

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const url = new URL(req.url);
    const rawTab = url.searchParams.get("tab") ?? "new";
    const tab = (
      ["new", "callbacks", "my_cases", "stage2_review"].includes(rawTab) ? rawTab : "new"
    ) as StaffQueueTab;
    const data = getStaffQueueOverview(principal, { tab });
    return NextResponse.json(data, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load staff queue");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const { caseId } = z.object({ caseId: z.string().min(4).max(64) }).parse(await req.json());
    selfAssignCase(principal, caseId);
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to self-assign case");
  }
}
