import { getEnv } from "@/config/env";
import { logger } from "@/security/logger";
import { safeOutboundFetch, type SafeFetchOptions } from "@/security/ssrf";

export interface OutboundOtpSms {
  toE164: string;
  code: string;
  purpose: string;
}

export interface SmsSender {
  sendOtp(message: OutboundOtpSms, fetchOptions?: SafeFetchOptions): Promise<void>;
}

export class ConsoleSmsSender implements SmsSender {
  public readonly sent: OutboundOtpSms[] = [];

  async sendOtp(message: OutboundOtpSms): Promise<void> {
    this.sent.push(message);
    // Development/test only: never used in production live SMS delivery.
    logger.info(
      {
        phoneLast4: message.toE164.slice(-4),
        purpose: message.purpose,
        otpCode: message.code,
      },
      "DEV OTP SMS (not delivered)",
    );
  }
}

class DltHttpSmsSender implements SmsSender {
  async sendOtp(message: OutboundOtpSms, fetchOptions?: SafeFetchOptions): Promise<void> {
    const env = getEnv();
    if (!env.SMS_API_KEY) {
      throw new Error("SMS_API_KEY is not configured");
    }

    const digits10 = message.toE164.replace(/^\+91/, "");
    const endpoint = env.SMS_API_URL ?? "https://www.fast2sms.com/dev/bulkV2";

    const payload = env.SMS_API_URL
      ? {
          to: message.toE164,
          phone: digits10,
          otp: message.code,
          senderId: env.SMS_SENDER_ID ?? "LFPART",
          templateId: env.SMS_TEMPLATE_ID,
          message: `Your Lifepartner24 verification code is ${message.code}. Valid for 10 minutes. Do not share it with anyone.`,
        }
      : {
          route: env.SMS_TEMPLATE_ID ? "dlt" : "otp",
          sender_id: env.SMS_SENDER_ID ?? "LFPART",
          message: env.SMS_TEMPLATE_ID ?? message.code,
          variables_values: message.code,
          numbers: digits10,
          flash: 0,
        };

    const res = await safeOutboundFetch(endpoint, {
      ...fetchOptions,
      method: "POST",
      headers: {
        authorization: env.SMS_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(`SMS gateway failed with HTTP ${res.status}`);
    }
  }
}

export function isSmsConfigured(): boolean {
  const env = getEnv();
  if (env.SMS_PROVIDER === "dlt_http") {
    return Boolean(env.SMS_API_KEY);
  }
  return env.NODE_ENV !== "production" || env.LP_TEMP_DEPLOYMENT_MODE;
}

export function getSmsSender(): SmsSender {
  const env = getEnv();
  return env.SMS_PROVIDER === "dlt_http" ? new DltHttpSmsSender() : new ConsoleSmsSender();
}
