import { NextResponse, type NextRequest } from "next/server";
import { buildSecurityHeaders } from "@/server/security/headers";

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

export function resolveHostKind(
  hostHeader: string | null,
  overrideHeader: string | null,
  allowDevOverride: boolean,
): "www" | "desk" {
  const host = (hostHeader ?? "").split(":")[0]?.toLowerCase() ?? "";
  if (host.startsWith("desk.")) {
    return "desk";
  }
  if (allowDevOverride && overrideHeader?.toLowerCase() === "desk") {
    return "desk";
  }
  return "www";
}

function isDeskPath(pathname: string): boolean {
  return pathname === "/desk" || pathname.startsWith("/desk/") || pathname.startsWith("/api/desk/");
}

function isSharedAllowedPath(pathname: string): boolean {
  return (
    pathname === "/api/health" ||
    pathname === "/icon.svg" ||
    pathname === "/robots.txt"
  );
}

function isPrivateNoStorePath(pathname: string): boolean {
  return (
    pathname.startsWith("/account") ||
    pathname.startsWith("/desk") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/api/")
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const nonce = generateNonce();
  const isDev = process.env.NODE_ENV !== "production";
  const allowOverride =
    isDev && process.env.ALLOW_DEV_HOST_OVERRIDE === "true";

  const hostKind = resolveHostKind(
    request.headers.get("host"),
    request.headers.get("x-lp-host"),
    allowOverride,
  );

  const isHttps =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

  const secHeaders = buildSecurityHeaders({
    nonce,
    isDev,
    noStore: isPrivateNoStorePath(pathname),
    isHttps,
  });

  // Strict host-based routing isolation
  if (hostKind === "www" && isDeskPath(pathname)) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: {
        ...secHeaders,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  }

  if (hostKind === "desk" && !isDeskPath(pathname) && !isSharedAllowedPath(pathname)) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: {
        ...secHeaders,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  }

  // Strip spoofable internal headers before forwarding
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-nonce");
  requestHeaders.delete("x-lp-host-kind");
  requestHeaders.delete("x-lp-request-id");
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-lp-host-kind", hostKind);
  requestHeaders.set("x-lp-request-id", crypto.randomUUID());

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  for (const [k, v] of Object.entries(secHeaders)) {
    response.headers.set(k, v);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/).*)"],
};
