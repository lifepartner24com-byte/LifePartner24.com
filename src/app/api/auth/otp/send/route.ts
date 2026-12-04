import { NextResponse } from "next/server";
import { z } from "zod";
import {
  RateLimitError,
  requestOtp,
  ValidationError,
} from "@/server/dal";
import { buildAnonymousPrincipal, extractClientIp } from "@/server/auth/principals";
import { getSmsProvider } from "@/server/services/sms";
import { verifyTurnstileToken } from "@/server/services/turnstile";
import { logger } from "@/server/security/logger";

const sendOtpSchema = z.object({
  phone: z.string().min(10).max(20),
  turnstileToken: z.string().min(1).max(2048),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const rawText = await req.text();
    if (rawText.length > 8 * 1024) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    const parsed = sendOtpSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const turnstile = await verifyTurnstileToken(
      parsed.data.turnstileToken,
      extractClientIp(req),
    );
    if (!turnstile.success) {
      return NextResponse.json(
        { error: "Verification check failed. Please retry." },
        { status: 400 },
      );
    }

    const principal = buildAnonymousPrincipal(req);
    const result = await requestOtp(principal, {
      phoneRaw: parsed.data.phone,
      smsProvider: getSmsProvider(),
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof RateLimitError) {
      return NextResponse.json(
        { error: err.message },
        {
          status: 429,
          headers: { "Retry-After": String(err.retryAfterSeconds) },
        },
      );
    }
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    logger.error({ err, msg: "OTP send error" });
    return NextResponse.json({ error: "Unable to process request" }, { status: 500 });
  }
}
