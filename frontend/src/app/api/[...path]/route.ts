import { NextResponse } from "next/server";
import { getBackendBaseUrl } from "@/lib/backendClient";

export const dynamic = "force-dynamic";

const FORWARD_REQ_HEADERS = [
  "accept",
  "content-type",
  "cookie",
  "origin",
  "referer",
  "sec-fetch-site",
  "user-agent",
  "x-csrf-token",
  "x-lp-request-id",
  "cf-connecting-ip",
  "x-forwarded-for",
];

const FORWARD_RES_HEADERS = [
  "cache-control",
  "content-disposition",
  "content-type",
  "cross-origin-resource-policy",
  "location",
  "retry-after",
  "x-content-type-options",
];

async function proxyToBackend(
  req: Request,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await context.params;
  const incomingUrl = new URL(req.url);
  const targetUrl = `${getBackendBaseUrl()}/api/${path.map(encodeURIComponent).join("/")}${incomingUrl.search}`;

  const outHeaders = new Headers();
  for (const name of FORWARD_REQ_HEADERS) {
    const val = req.headers.get(name);
    if (val) outHeaders.set(name, val);
  }

  const host = req.headers.get("host");
  if (host) {
    outHeaders.set("x-forwarded-host", host);
  }
  const secret = process.env.INTERNAL_PROXY_SECRET?.trim();
  if (secret) {
    outHeaders.set("x-lp-proxy-secret", secret);
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const bodyBuf = hasBody ? await req.arrayBuffer() : undefined;

  let backendRes: Response;
  try {
    backendRes = await fetch(targetUrl, {
      method,
      headers: outHeaders,
      body: hasBody ? bodyBuf : undefined,
      redirect: "manual",
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      { error: "Backend service unavailable" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const resHeaders = new Headers();
  for (const name of FORWARD_RES_HEADERS) {
    const val = backendRes.headers.get(name);
    if (val) resHeaders.set(name, val);
  }

  const getSetCookie = (
    backendRes.headers as unknown as { getSetCookie?: () => string[] }
  ).getSetCookie;
  if (typeof getSetCookie === "function") {
    for (const cookie of getSetCookie.call(backendRes.headers)) {
      resHeaders.append("set-cookie", cookie);
    }
  } else {
    const singleCookie = backendRes.headers.get("set-cookie");
    if (singleCookie) resHeaders.append("set-cookie", singleCookie);
  }

  const payload = await backendRes.arrayBuffer();
  return new NextResponse(payload, {
    status: backendRes.status,
    headers: resHeaders,
  });
}

export const GET = proxyToBackend;
export const POST = proxyToBackend;
export const PUT = proxyToBackend;
export const PATCH = proxyToBackend;
export const DELETE = proxyToBackend;
export const HEAD = proxyToBackend;
export const OPTIONS = proxyToBackend;
