import { cookies, headers } from "next/headers";

export class BackendApiError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "BackendApiError";
  }
}

export class UnauthorizedError extends BackendApiError {
  constructor(message = "Authentication required") {
    super(401, message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends BackendApiError {
  constructor(message = "Access denied") {
    super(403, message);
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends BackendApiError {
  constructor(message = "Resource not found") {
    super(404, message);
    this.name = "NotFoundError";
  }
}

export function getBackendBaseUrl(): string {
  const raw = process.env.BACKEND_URL?.trim() || "http://127.0.0.1:4000";
  return raw.replace(/\/$/, "");
}

export async function fetchBackendSsr<T>(path: string): Promise<T> {
  const cookieStore = await cookies();
  const h = await headers();
  const cookieHeader = cookieStore
    .getAll()
    .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
    .join("; ");

  const forwardHeaders: Record<string, string> = {
    Accept: "application/json",
  };
  if (cookieHeader) forwardHeaders.cookie = cookieHeader;
  const ua = h.get("user-agent");
  if (ua) forwardHeaders["user-agent"] = ua;
  const cfIp = h.get("cf-connecting-ip");
  if (cfIp) forwardHeaders["cf-connecting-ip"] = cfIp;
  const xff = h.get("x-forwarded-for");
  if (xff) forwardHeaders["x-forwarded-for"] = xff;
  const reqId = h.get("x-lp-request-id");
  if (reqId) forwardHeaders["x-lp-request-id"] = reqId;
  const secret = process.env.INTERNAL_PROXY_SECRET?.trim();
  if (secret) forwardHeaders["x-lp-proxy-secret"] = secret;

  const res = await fetch(`${getBackendBaseUrl()}${path}`, {
    method: "GET",
    headers: forwardHeaders,
    cache: "no-store",
  });

  if (!res.ok) {
    let msg = `Backend request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) msg = errBody.error;
    } catch {
      // ignore non-JSON error
    }
    if (res.status === 401) throw new UnauthorizedError(msg);
    if (res.status === 403) throw new ForbiddenError(msg);
    if (res.status === 404) throw new NotFoundError(msg);
    throw new BackendApiError(res.status, msg);
  }

  return (await res.json()) as T;
}
