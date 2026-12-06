import { NextResponse } from "next/server";
import { z } from "zod";
import { changeMemberPassword } from "@/server/dal";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const body = passwordSchema.parse(await req.json());
    await changeMemberPassword(principal, body);

    return NextResponse.json(
      { ok: true, message: "Password updated successfully." },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return handleApiError(err, "Unable to change password");
  }
}
