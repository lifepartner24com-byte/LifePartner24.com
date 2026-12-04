import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { getEnv } from "@/server/config/env";
import { UnauthorizedError } from "@/server/dal/types";

export interface AccessJwtIdentity {
  sub: string;
  email: string;
}

const jwksCache = new Map<string, JWTVerifyGetKey>();

function getRemoteJwks(teamDomain: string): JWTVerifyGetKey {
  const normalized = teamDomain.startsWith("https://")
    ? teamDomain.replace(/\/$/, "")
    : `https://${teamDomain.replace(/\/$/, "")}`;
  let jwks = jwksCache.get(normalized);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${normalized}/cdn-cgi/access/certs`));
    jwksCache.set(normalized, jwks);
  }
  return jwks;
}

export async function verifyCloudflareAccessJwt(
  req: Request,
  options: {
    keyResolver?: JWTVerifyGetKey;
    teamDomain?: string;
    audience?: string;
  } = {},
): Promise<AccessJwtIdentity> {
  const env = getEnv();
  const teamDomain = options.teamDomain ?? env.CF_ACCESS_TEAM_DOMAIN;
  const audience = options.audience ?? env.CF_ACCESS_AUD;

  if (!teamDomain || !audience) {
    if (env.NODE_ENV !== "production" && env.ALLOW_DEV_HOST_OVERRIDE) {
      const devEmail = req.headers.get("x-dev-access-email") ?? "dev-staff@lifepartner24.com";
      return { sub: `dev:${devEmail}`, email: devEmail };
    }
    throw new UnauthorizedError("Cloudflare Access configuration is required");
  }

  const jwt = req.headers.get("cf-access-jwt-assertion");
  if (!jwt) {
    throw new UnauthorizedError("Missing Cloudflare Access assertion");
  }

  const normalizedDomain = teamDomain.startsWith("https://")
    ? teamDomain.replace(/\/$/, "")
    : `https://${teamDomain.replace(/\/$/, "")}`;

  try {
    const resolver = options.keyResolver ?? getRemoteJwks(normalizedDomain);
    const { payload } = await jwtVerify(jwt, resolver, {
      issuer: normalizedDomain,
      audience,
    });
    const sub = typeof payload.sub === "string" ? payload.sub : "";
    const email = typeof payload.email === "string" ? payload.email : "";
    if (!sub || !email) {
      throw new UnauthorizedError("Invalid Cloudflare Access claims");
    }
    return { sub, email };
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError("Invalid Cloudflare Access assertion");
  }
}
