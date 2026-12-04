import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { toggleProfilePause, transitionCaseState } from "@/server/dal";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("pause"),
    paused: z.boolean(),
  }),
  z.object({
    action: z.literal("withdraw"),
    caseId: z.string().min(4).max(64),
    expectedVersion: z.number().int().positive(),
    reason: z.string().max(400).optional(),
  }),
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const { id } = await context.params;
    const body = actionSchema.parse(await req.json());

    if (body.action === "pause") {
      const res = toggleProfilePause(principal, id, body.paused);
      return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
    }

    const res = transitionCaseState(principal, {
      caseId: body.caseId,
      toState: "Closed",
      transitionId: "T33",
      expectedVersion: body.expectedVersion,
      closedOutcome: "Withdrawn",
      notes: body.reason ?? "Withdrawn by member",
    });
    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to complete profile action");
  }
}
