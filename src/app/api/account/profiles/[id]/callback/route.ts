import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { requestCaseCallback } from "@/server/dal";

const callbackSchema = z.object({
  caseId: z.string().min(4).max(64),
  windowStart: z.number().int().positive().optional(),
  windowEnd: z.number().int().positive().optional(),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const body = callbackSchema.parse(await req.json());
    const now = Date.now();
    const result = requestCaseCallback(principal, body.caseId, {
      windowStart: body.windowStart ?? now + 60 * 60 * 1000,
      windowEnd: body.windowEnd ?? now + 3 * 60 * 60 * 1000,
      now,
    });
    return NextResponse.json(result, { status: 201, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to request callback");
  }
}
