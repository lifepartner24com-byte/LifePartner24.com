import { afterEach, describe, expect, it } from "vitest";
import { parseEnv } from "@/server/config/env";
import { safeOutboundFetch } from "@/server/security/ssrf";
import { SharedStaticCache } from "@/server/services/cache";
import {
  containsProhibitedFinancialPattern,
  decryptField,
  encryptField,
  normalizeLedgerFreeText,
} from "@/server/services/crypto";
import { initTestEnv } from "../helpers/test-env";

describe("Crypto, Validation, SSRF & Cache Privacy", () => {
  afterEach(() => {
    initTestEnv();
  });

  it("rejects weak or unsafe production env configuration", () => {
    initTestEnv();
    expect(() =>
      parseEnv({
        ...process.env,
        NODE_ENV: "production",
        ALLOW_DEV_HOST_OVERRIDE: "true",
      }),
    ).toThrow();

    expect(() =>
      parseEnv({
        ...process.env,
        DB_KEY: "too-short",
      }),
    ).toThrow();
  });

  it("encrypts fields with AES-256-GCM and rejects AAD tampering", () => {
    initTestEnv();
    const blob = encryptField("accounts", "phone_enc", "acc_1", "+919291456431");
    expect(decryptField("accounts", "phone_enc", "acc_1", blob)).toBe("+919291456431");

    // Moving ciphertext to another row or column must fail authentication tag check
    expect(() => decryptField("accounts", "phone_enc", "acc_2", blob)).toThrow();
    expect(() => decryptField("accounts", "email_enc", "acc_1", blob)).toThrow();
  });

  it("normalizes ledger free text before digit and UPI checks", () => {
    expect(normalizeLedgerFreeText("1234 5678-9012.3456")).toBe("1234567890123456");

    expect(containsProhibitedFinancialPattern("123456789")).toBe(true);
    expect(containsProhibitedFinancialPattern("1234 5678 9012")).toBe(true);
    expect(containsProhibitedFinancialPattern("1234-5678-9012")).toBe(true);
    expect(containsProhibitedFinancialPattern("1234.5678.9012")).toBe(true);
    expect(containsProhibitedFinancialPattern("send to ramesh@okicici")).toBe(true);
    expect(containsProhibitedFinancialPattern("IFSC SBIN0001234")).toBe(true);
    expect(containsProhibitedFinancialPattern("Confirmed with receipt #45 on call")).toBe(false);
  });

  it("blocks SSRF attempts (private IPs, metadata endpoints, unallowlisted hosts, bad redirects)", async () => {
    await expect(safeOutboundFetch("http://challenges.cloudflare.com/")).rejects.toThrow(/HTTPS/);
    await expect(safeOutboundFetch("https://127.0.0.1/secret")).rejects.toThrow(/IP addresses/);
    await expect(safeOutboundFetch("https://169.254.169.254/latest/meta-data/")).rejects.toThrow();
    await expect(safeOutboundFetch("https://evil.example.com/hook")).rejects.toThrow(/allowlist/);

    // Allowlisted host resolving to private/loopback/CGNAT/link-local IP must be blocked
    for (const badIp of ["127.0.0.1", "10.0.0.5", "172.16.1.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "::1"]) {
      await expect(
        safeOutboundFetch("https://api.msg91.com/send", {
          lookup: async () => [{ address: badIp }],
        }),
      ).rejects.toThrow(/disallowed IP/);
    }

    // Redirect to unallowlisted host must be blocked
    await expect(
      safeOutboundFetch("https://api.msg91.com/send", {
        lookup: async () => [{ address: "104.18.1.1" }],
        fetchImpl: async () =>
          new Response(null, {
            status: 302,
            headers: { location: "https://internal.corp/steal" },
          }),
      }),
    ).rejects.toThrow(/allowlist/);
  });

  it("refuses per-user/private namespaces in SharedStaticCache", () => {
    const cache = new SharedStaticCache();
    cache.set("lookup:religions", ["Hindu", "Christian"]);
    expect(cache.get("lookup:religions")).toEqual(["Hindu", "Christian"]);

    for (const badKey of ["account:123", "profile:p1", "case:c1", "session:s1", "staff:u1"]) {
      expect(() => cache.set(badKey, { secret: true })).toThrow(/private/);
      expect(() => cache.get(badKey)).toThrow(/private/);
    }
  });
});
