import { getEnv } from "@/server/config/env";
import { safeOutboundFetch, type SafeFetchOptions } from "@/server/security/ssrf";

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

  if (env.NODE_ENV !== "production" && !env.TURNSTILE_SECRET_KEY) {
    if (!token || token === "fail") {
      return { success: false, errorCodes: ["missing-or-invalid-dev-token"] };
    }
    return { success: true };
  }

  if (!token || !env.TURNSTILE_SECRET_KEY) {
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
