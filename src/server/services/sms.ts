import { getEnv } from "@/server/config/env";
import { logger } from "@/server/security/logger";

export interface SmsTemplateVars {
  otp?: string;
  ref?: string;
  sla?: string;
}

const ALLOWED_VAR_KEYS = new Set(["otp", "ref", "sla"]);

export function renderAllowedSmsTemplate(
  templateBody: string,
  vars: SmsTemplateVars,
): string {
  const placeholders = [...templateBody.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]!);
  for (const key of placeholders) {
    if (!ALLOWED_VAR_KEYS.has(key)) {
      throw new Error(`Disallowed SMS template variable '{${key}}'`);
    }
  }
  return templateBody
    .replaceAll("{otp}", vars.otp ?? "")
    .replaceAll("{ref}", vars.ref ?? "")
    .replaceAll("{sla}", vars.sla ?? "");
}

export interface SmsProvider {
  sendOtp(toE164: string, otpCode: string): Promise<{ providerMessageId: string }>;
}

export class ConsoleStubSmsProvider implements SmsProvider {
  public readonly sent: Array<{ toE164: string; body: string }> = [];

  async sendOtp(toE164: string, otpCode: string): Promise<{ providerMessageId: string }> {
    const body = renderAllowedSmsTemplate(
      "{otp} is your Lifepartner24 login code. Valid 5 minutes. Never share it. Lifepartner24 will never ask for payment by link or QR.",
      { otp: otpCode },
    );
    this.sent.push({ toE164, body });
    logger.info({ msg: "ConsoleStubSmsProvider queued OTP" });
    return { providerMessageId: `stub-${Date.now()}` };
  }
}

export function getSmsProvider(): SmsProvider {
  const env = getEnv();
  if (env.SMS_PROVIDER === "console") {
    return new ConsoleStubSmsProvider();
  }
  // Phase 3/launch wires the owner-selected India DLT provider (OI-10) behind safeOutboundFetch
  throw new Error(`Configured SMS_PROVIDER '${env.SMS_PROVIDER}' requires DLT credentials (OI-10)`);
}
