import { NextResponse } from "next/server";
import { z } from "zod";
import {
  listOwnSessions,
  NotFoundError,
  revokeOwnSession,
  UnauthorizedError,
} from "@/server/dal";
import { requireMemberPrincipal } from "@/server/auth/principals";

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const sessions = listOwnSessions(principal);
    return NextResponse.json(
      { sessions },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Unable to list sessions" }, { status: 500 });
  }
}

const revokeSchema = z.object({
  sessionId: z.string().min(10).max(64),
});

export async function DELETE(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const parsed = revokeSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    revokeOwnSession(principal, parsed.data.sessionId);
    return NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    return NextResponse.json({ error: "Unable to revoke session" }, { status: 500 });
  }
}
