import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { deriveCsrfToken, verifyCsrfToken, verifyOriginAndHost } from "@/security/csrf";
import { buildCspHeader, buildSecurityHeaders } from "@/security/headers";
import { initTestEnv } from "../helpers/test-env";

afterEach(() => {
  initTestEnv();
});

describe("Security Headers, CSRF & Origin Verification (Express + Frontend Proxy)", () => {
  it("builds unique nonce CSP and enforces private no-store headers", () => {
    const csp1 = buildCspHeader("nonce-abc-123");
    const csp2 = buildCspHeader("nonce-xyz-789");
    expect(csp1).toContain("'strict-dynamic'");
    expect(csp1).toContain("frame-ancestors 'none'");
    expect(csp1).not.toEqual(csp2);

    const headers = buildSecurityHeaders({ nonce: "n1", noStore: true });
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(headers["Cache-Control"]).toContain("no-store");
  });

  it("verifies CSRF HMAC tokens bound to session secret", () => {
    const secret = crypto.randomBytes(32);
    const token = deriveCsrfToken(secret, "sess_1");
    expect(verifyCsrfToken(secret, "sess_1", token)).toBe(true);
    expect(verifyCsrfToken(secret, "sess_2", token)).toBe(false);
    expect(verifyCsrfToken(secret, "sess_1", "tampered")).toBe(false);
  });

  it("validates allowed origins and forwarded proxy headers when INTERNAL_PROXY_SECRET matches", () => {
    initTestEnv();
    const allowed = ["https://lifepartner24.com", "https://desk.lifepartner24.com"];

    const okDirect = verifyOriginAndHost(
      {
        method: "POST",
        headers: {
          host: "lifepartner24.com",
          origin: "https://lifepartner24.com",
          "sec-fetch-site": "same-origin",
        },
      },
      allowed,
    );
    expect(okDirect).toEqual({ ok: true });

    const okProxied = verifyOriginAndHost(
      {
        method: "POST",
        headers: {
          host: "lp24-backend.onrender.com",
          "x-forwarded-host": "lifepartner24.com",
          "x-lp-proxy-secret": "test-internal-proxy-secret-32chars!!",
          origin: "https://lifepartner24.com",
          "sec-fetch-site": "same-origin",
        },
      },
      allowed,
      { internalProxySecret: "test-internal-proxy-secret-32chars!!" },
    );
    expect(okProxied).toEqual({ ok: true });

    const crossSiteRejected = verifyOriginAndHost(
      {
        method: "POST",
        headers: {
          host: "lifepartner24.com",
          origin: "https://evil.example.com",
          "sec-fetch-site": "cross-site",
        },
      },
      allowed,
    );
    expect(crossSiteRejected.ok).toBe(false);

    // Frontend Next.js proxy exists and enforces nonce CSP & no-store on sensitive routes
    const proxyPath = path.resolve(process.cwd(), "..", "frontend", "src", "proxy.ts");
    const proxySource = fs.readFileSync(proxyPath, "utf8");
    expect(proxySource).toContain("buildSecurityHeaders");
    expect(proxySource).toContain("isPrivateNoStorePath");
  });
});
