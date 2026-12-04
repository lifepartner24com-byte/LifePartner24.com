import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { listMemberNotifications, markMemberNotificationRead } from "@/server/dal";

export function GET(req: Request): NextResponse {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const items = listMemberNotifications(principal);
    return NextResponse.json({ notifications: items }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load notifications");
  }
}

export async function PATCH(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const { notificationId } = z
      .object({ notificationId: z.string().min(4).max(64) })
      .parse(await req.json());
    markMemberNotificationRead(principal, notificationId);
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to mark notification as read");
  }
}
