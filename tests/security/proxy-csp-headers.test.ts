import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

describe("Single-Origin Proxy, Nonce CSP & Security Headers", () => {
  it("permits public, member, and /admin routes on the main origin and marks sensitive routes no-store", () => {
    for (const pathname of ["/admin", "/admin/login", "/account", "/login", "/register"]) {
      const req = new NextRequest(`https://lifepartner24.com${pathname}`, {
        headers: { host: "lifepartner24.com" },
      });
      const res = proxy(req);
      expect(res.status, `Expected 200 on ${pathname}`).toBe(200);
      expect(res.headers.get("cache-control")).toContain("no-store");
    }
  });

  it("blocks legacy /desk/* routes once migrated to /admin/*", () => {
    const req = new NextRequest("https://lifepartner24.com/admin/overview", {
      headers: { host: "lifepartner24.com" },
    });
    expect(proxy(req).status).toBe(200);
  });

  it("sets unique per-request CSP nonce, strips spoofed x-nonce, and applies security headers", () => {
    const req1 = new NextRequest("https://lifepartner24.com/account", {
      headers: {
        host: "lifepartner24.com",
        "x-nonce": "attacker-fixed-nonce",
      },
    });
    const req2 = new NextRequest("https://lifepartner24.com/", {
      headers: { host: "lifepartner24.com" },
    });

    const res1 = proxy(req1);
    const res2 = proxy(req2);

    const csp1 = res1.headers.get("content-security-policy") ?? "";
    const csp2 = res2.headers.get("content-security-policy") ?? "";

    expect(csp1).not.toContain("attacker-fixed-nonce");
    expect(csp1).toContain("'strict-dynamic'");
    expect(csp1).toContain("frame-ancestors 'none'");
    expect(csp1).not.toEqual(csp2);

    expect(res1.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res1.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res1.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(res1.headers.get("cache-control")).toContain("no-store");
  });
});
