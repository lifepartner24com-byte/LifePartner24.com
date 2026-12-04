import crypto from "node:crypto";
import { getEnv, parseFieldKeys } from "@/server/config/env";

const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ID_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

/**
 * Generates a 128-bit random base32 TEXT primary key (26 chars).
 */
export function generateId(): string {
  const bytes = crypto.randomBytes(16);
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ID_ALPHABET[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) {
    out += ID_ALPHABET[(buffer << (5 - bits)) & 31];
  }
  return out.slice(0, 26);
}

/**
 * Generates a random human-readable case reference: LP-XXXX-XX (Crockford base32).
 */
export function generateCaseRef(): string {
  const bytes = crypto.randomBytes(6);
  let chars = "";
  for (const b of bytes) {
    chars += CROCKFORD_ALPHABET[b & 31];
  }
  return `LP-${chars.slice(0, 4)}-${chars.slice(4, 6)}`;
}

/**
 * Generates a 256-bit opaque session/CSRF token (base64url).
 */
export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function sha256Token(token: string): Buffer {
  return crypto.createHash("sha256").update(token, "utf8").digest();
}

export function hmacKeyedHash(keyHex: string, value: string): Buffer {
  return crypto
    .createHmac("sha256", Buffer.from(keyHex, "hex"))
    .update(value, "utf8")
    .digest();
}

export function timingSafeEqualBuffers(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, "utf8");
  const bBuf = Buffer.from(b, "utf8");
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

/**
 * Encrypts a string field with AES-256-GCM:
 * keyId(1B) || nonce(12B) || ciphertext || tag(16B)
 * Bound via AAD to `${table}.${column}.${rowId}`.
 */
export function encryptField(
  table: string,
  column: string,
  rowId: string,
  plaintext: string,
): Buffer {
  const env = getEnv();
  const keys = parseFieldKeys(env.FIELD_KEYS);
  const highestKeyId = Math.max(...keys.keys());
  const key = keys.get(highestKeyId);
  if (!key) throw new Error("Active field encryption key not found");

  const nonce = crypto.randomBytes(12);
  const aad = Buffer.from(`${table}.${column}.${rowId}`, "utf8");
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([Buffer.from([highestKeyId]), nonce, ciphertext, tag]);
}

export function decryptField(
  table: string,
  column: string,
  rowId: string,
  blob: Buffer,
): string {
  if (blob.length < 1 + 12 + 16) {
    throw new Error("Encrypted field blob is truncated");
  }
  const keyId = blob[0]!;
  const nonce = blob.subarray(1, 13);
  const tag = blob.subarray(blob.length - 16);
  const ciphertext = blob.subarray(13, blob.length - 16);

  const env = getEnv();
  const keys = parseFieldKeys(env.FIELD_KEYS);
  const key = keys.get(keyId);
  if (!key) throw new Error(`Unknown field encryption keyId: ${keyId}`);

  const aad = Buffer.from(`${table}.${column}.${rowId}`, "utf8");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/**
 * Normalizes and validates Indian mobile numbers (+91 followed by 10 digits starting 6-9).
 */
export function normalizePhoneIN(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  let digits = cleaned;
  if (digits.startsWith("+91")) {
    digits = digits.slice(3);
  } else if (digits.startsWith("91") && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 11) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw new Error("Invalid Indian mobile number");
  }
  return `+91${digits}`;
}

export function phoneLast4(e164: string): string {
  return e164.slice(-4);
}

/**
 * Strips spaces, hyphens, and dots before checking for prohibited UPI IDs,
 * bank account numbers, or card numbers in ledger free-text fields.
 */
export function normalizeLedgerFreeText(input: string): string {
  return input.replace(/[\s.\-]/g, "");
}

export function containsProhibitedFinancialPattern(input: string): boolean {
  const normalized = normalizeLedgerFreeText(input);
  if (normalized.includes("@")) return true;
  if (/\d{9,}/.test(normalized)) return true;
  if (/upi:\/\//i.test(normalized)) return true;
  if (/[A-Za-z]{4}0[A-Za-z0-9]{6}/.test(normalized)) return true;
  return false;
}

/**
 * Sanitizes staff FTS5 search queries by tokenizing alphanumeric words and quoting each token.
 * Prevents FTS5 operator injection (NEAR, NOT, OR, column filters).
 */
export function sanitizeFtsMatchQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^A-Za-z0-9\u0900-\u097F\u0C00-\u0C7F-]/g, ""))
    .filter((t) => t.length > 0)
    .slice(0, 8);
  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t.replaceAll('"', "")}"*`).join(" ");
}
