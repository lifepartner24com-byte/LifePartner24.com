import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

describe("Proxy Host Isolation, Nonce CSP & Security Headers", () => {
  it("blocks /desk/* and /api/desk/* on public host with 404", () => {
    const req1 = new NextRequest("https://lifepartner24.com/desk/login", {
      headers: { host: "lifepartner24.com" },
    });
    expect(proxy(req1).status).toBe(404);

    const req2 = new NextRequest("https://www.lifepartner24.com/api/desk/auth/login", {
      headers: { host: "www.lifepartner24.com" },
    });
    expect(proxy(req2).status).toBe(404);
  });

  it("blocks public/member routes on desk host with 404 and permits /desk/* + /api/desk/*", () => {
    const reqPublicOnDesk = new NextRequest("https://desk.lifepartner24.com/account", {
      headers: { host: "desk.lifepartner24.com" },
    });
    expect(proxy(reqPublicOnDesk).status).toBe(404);

    const reqDeskOnDesk = new NextRequest("https://desk.lifepartner24.com/desk/queue", {
      headers: { host: "desk.lifepartner24.com" },
    });
    const res = proxy(reqDeskOnDesk);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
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
