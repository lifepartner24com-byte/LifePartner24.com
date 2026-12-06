import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/server/config/env";
import { requestMemberPasswordReset } from "@/server/dal";
import { handleApiError, NO_STORE_HEADERS, verifyPublicFormSecurity } from "@/server/auth/http";
import { getEmailSender, isEmailConfigured } from "@/server/services/email";

const forgotSchema = z.object({
  email: z.string().email().max(160),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const body = forgotSchema.parse(await req.json());
    const principal = await verifyPublicFormSecurity(req, body.turnstileToken, body.website);
    const result = requestMemberPasswordReset(principal, { email: body.email });

    if (result.resetToken && result.recipientEmail) {
      const env = getEnv();
      const baseOrigin =
        env.NODE_ENV === "production"
          ? env.PUBLIC_ORIGIN.replace(/\/$/, "")
          : `http://${env.APP_HOST}:${env.APP_PORT}`;
      const resetUrl = `${baseOrigin}/reset-password?token=${encodeURIComponent(result.resetToken)}`;

      const sender = getEmailSender();
      await sender.send({
        to: result.recipientEmail,
        subject: "Reset your Lifepartner24 password",
        text: `We received a request to reset your Lifepartner24 account password.\n\nOpen this link within 30 minutes to set a new password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
      });
    }

    return NextResponse.json(
      {
        message:
          "If an account is registered with that email address, a password reset link has been sent.",
        smtpConfigured: isEmailConfigured(),
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return handleApiError(err, "Unable to process password reset request");
  }
}
