import crypto from "node:crypto";
import { safeOutboundFetch, type SafeFetchOptions } from "./ssrf";

const OFFLINE_COMMON_PASSWORDS = new Set([
  "password",
  "password123",
  "password123!",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "admin123",
  "letmein123",
  "welcome123",
  "lifepartner24",
  "iloveyou123",
]);

export function validateStaffPasswordStrength(password: string): string | null {
  if (password.length < 12) {
    return "Password must be at least 12 characters long";
  }
  if (password.length > 128) {
    return "Password must not exceed 128 characters";
  }
  if (OFFLINE_COMMON_PASSWORDS.has(password.toLowerCase())) {
    return "Password is too common and cannot be used";
  }
  return null;
}

export async function isPasswordBreached(
  password: string,
  fetchOptions?: SafeFetchOptions,
): Promise<boolean> {
  if (OFFLINE_COMMON_PASSWORDS.has(password.toLowerCase())) {
    return true;
  }

  const sha1 = crypto.createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  try {
    const res = await safeOutboundFetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      ...fetchOptions,
      headers: {
        "Add-Padding": "true",
      },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const body = await res.text();
    for (const line of body.split(/\r?\n/)) {
      const [hashSuffix, countStr] = line.trim().split(":");
      if (hashSuffix === suffix && Number(countStr ?? "0") > 0) {
        return true;
      }
    }
    return false;
  } catch {
    // Offline fallback already checked above; fail open on transient HIBP network outage
    return false;
  }
}
