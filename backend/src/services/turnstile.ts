import { getEnv } from "@/config/env";
import { safeOutboundFetch, type SafeFetchOptions } from "@/security/ssrf";

export interface TurnstileResult {
  success: boolean;
  errorCodes?: string[];
}

export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string,
  fetchOptions?: SafeFetchOptions,
): Promise<TurnstileResult> {
  const env = getEnv();

  // When Turnstile is not configured, rely on the server-side honeypot and
  // durable rate limits instead of blocking visitors.
  if (!env.TURNSTILE_SECRET_KEY) {
    if (env.NODE_ENV !== "production" && token === "fail") {
      return { success: false, errorCodes: ["forced-dev-failure"] };
    }
    return { success: true };
  }

  if (!token) {
    return { success: false, errorCodes: ["missing-input-response"] };
  }

  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: token,
  });
  if (remoteIp) body.set("remoteip", remoteIp);

  const res = await safeOutboundFetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      ...fetchOptions,
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(4000),
    },
  );

  if (!res.ok) {
    return { success: false, errorCodes: ["siteverify-http-error"] };
  }
  const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
  return {
    success: Boolean(data.success),
    errorCodes: data["error-codes"],
  };
}
