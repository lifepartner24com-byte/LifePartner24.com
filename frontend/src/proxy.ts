import { NextResponse, type NextRequest } from "next/server";
import { buildSecurityHeaders } from "@/lib/securityHeaders";

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

function isPrivateNoStorePath(pathname: string): boolean {
  return (
    pathname.startsWith("/account") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/forgot-password") ||
    pathname.startsWith("/reset-password") ||
    pathname.startsWith("/api/")
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (
    process.env.LP_TEMP_DEPLOYMENT_MODE === "true" &&
    pathname.startsWith("/api/")
  ) {
    return NextResponse.json(
      { error: "This service is unavailable in the temporary public preview." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const nonce = generateNonce();
  const isDev = process.env.NODE_ENV !== "production";

  const isHttps =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

  const secHeaders = buildSecurityHeaders({
    nonce,
    isDev,
    noStore: isPrivateNoStorePath(pathname),
    isHttps,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-nonce");
  requestHeaders.delete("x-lp-request-id");
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-lp-request-id", crypto.randomUUID());
  const csp = secHeaders["Content-Security-Policy"];
  if (csp) {
    requestHeaders.set("Content-Security-Policy", csp);
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  for (const [k, v] of Object.entries(secHeaders)) {
    response.headers.set(k, v);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|images/).*)"],
};
