import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ConflictError,
  setupFirstAdmin,
  UnauthorizedError,
  ValidationError,
} from "@/server/dal";
import { verifyCloudflareAccessJwt } from "@/server/auth/accessJwt";
import { buildAnonymousPrincipal } from "@/server/auth/principals";
import { logger } from "@/server/security/logger";

const setupSchema = z.object({
  setupToken: z.string().min(16).max(256),
  username: z.string().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/),
  displayName: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(12).max(128),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    await verifyCloudflareAccessJwt(req);
    const rawText = await req.text();
    if (rawText.length > 16 * 1024) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    const parsed = setupSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid setup payload" }, { status: 400 });
    }

    const principal = buildAnonymousPrincipal(req);
    const res = await setupFirstAdmin(principal, parsed.data);
    return NextResponse.json(res, {
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ConflictError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    logger.error({ err, msg: "First-run setup error" });
    return NextResponse.json({ error: "Setup failed" }, { status: 500 });
  }
}
