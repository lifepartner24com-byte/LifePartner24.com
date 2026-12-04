import { cookies, headers } from "next/headers";
import { getEnv } from "@/server/config/env";
import {
  lookupMemberSession,
  lookupStaffSession,
  type AnonymousPrincipal,
  type MemberPrincipal,
  type StaffPrincipal,
} from "@/server/dal";
import { deriveCsrfToken } from "@/server/security/csrf";
import { generateId, hmacKeyedHash } from "@/server/services/crypto";
import { verifyCloudflareAccessJwt } from "./accessJwt";
import { MEMBER_COOKIE_NAME, STAFF_COOKIE_NAME } from "./cookies";

async function buildSsrAnonymousPrincipal(): Promise<AnonymousPrincipal> {
  const h = await headers();
  const env = getEnv();
  const requestId = h.get("x-lp-request-id") ?? generateId();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1";
  return {
    kind: "anonymous",
    requestId,
    ipHash: hmacKeyedHash(env.HMAC_PEPPER, ip),
    uaSummary: h.get("user-agent")?.slice(0, 64) ?? "Browser",
  };
}

export async function getSsrAnonymousPrincipal(): Promise<AnonymousPrincipal> {
  return buildSsrAnonymousPrincipal();
}

export async function getSsrMemberSession(): Promise<{
  principal: MemberPrincipal;
  csrfToken: string;
} | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(MEMBER_COOKIE_NAME)?.value;
  if (!token) return null;

  const anon = await buildSsrAnonymousPrincipal();
  const found = lookupMemberSession(anon, token);
  if (!found) return null;

  return {
    principal: found.principal,
    csrfToken: deriveCsrfToken(found.csrfSecret, found.principal.sessionId),
  };
}

export async function getSsrStaffSession(): Promise<{
  principal: StaffPrincipal;
  csrfToken: string;
} | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STAFF_COOKIE_NAME)?.value;
  if (!token) return null;

  const h = await headers();
  const syntheticReq = new Request("https://desk.local/", { headers: h });
  try {
    const accessIdentity = await verifyCloudflareAccessJwt(syntheticReq);
    const anon = await buildSsrAnonymousPrincipal();
    const found = lookupStaffSession(anon, token, {
      expectedAccessSub: accessIdentity.sub,
    });
    if (!found) return null;

    return {
      principal: found.principal,
      csrfToken: deriveCsrfToken(found.csrfSecret, found.principal.sessionId),
    };
  } catch {
    return null;
  }
}
