import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import {
  adminGetBiodataDetail,
  adminReviewProfileDecision,
  adminSetUserAccountStatus,
  adminUpdatePermittedProfileInfo,
  listAdminUsersAndProfiles,
} from "@/server/dal";

const usersActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_account_status"),
    accountId: z.string().min(4).max(64),
    status: z.enum(["active", "suspended"]),
  }),
  z.object({
    action: z.literal("edit_profile"),
    profileId: z.string().min(4).max(64),
    educationSummary: z.string().max(180).optional().nullable(),
    occupationSummary: z.string().max(180).optional().nullable(),
    showcasePublic: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("review_profile"),
    caseId: z.string().min(4).max(64),
    decision: z.enum(["approve", "reject"]),
    reason: z.string().max(200).optional().nullable(),
  }),
]);

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const url = new URL(req.url);
    const profileId = url.searchParams.get("profileId");
    if (profileId) {
      const detail = adminGetBiodataDetail(principal, profileId);
      return NextResponse.json(detail, { status: 200, headers: NO_STORE_HEADERS });
    }

    const search = url.searchParams.get("search") ?? "";
    const accountStatus = (url.searchParams.get("status") ?? "all") as
      | "all"
      | "active"
      | "suspended";
    const approvalFilter = (url.searchParams.get("approval") ?? "all") as
      | "all"
      | "pending"
      | "approved"
      | "rejected"
      | "no_profile";
    const page = Number(url.searchParams.get("page") ?? "1") || 1;
    const pageSize = Number(url.searchParams.get("pageSize") ?? "15") || 15;

    const data = listAdminUsersAndProfiles(principal, {
      search,
      accountStatus,
      approvalFilter,
      page,
      pageSize,
    });
    return NextResponse.json(data, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load users and profiles");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const body = usersActionSchema.parse(await req.json());

    if (body.action === "set_account_status") {
      adminSetUserAccountStatus(principal, {
        accountId: body.accountId,
        status: body.status,
      });
      return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "edit_profile") {
      adminUpdatePermittedProfileInfo(principal, body);
      return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    }

    const res = adminReviewProfileDecision(principal, body);
    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to update user or profile");
  }
}
