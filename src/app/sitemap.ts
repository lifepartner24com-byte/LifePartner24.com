import type { MetadataRoute } from "next";
import { getEnv } from "@/server/config/env";
import { getPublicNavVisibility } from "@/server/dal";
import { hmacKeyedHash } from "@/server/services/crypto";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const env = getEnv();
  const origin = env.PUBLIC_ORIGIN.replace(/\/$/, "");
  const anonPrincipal = {
    kind: "anonymous" as const,
    requestId: "sitemap",
    ipHash: hmacKeyedHash(env.HMAC_PEPPER, "sitemap"),
    uaSummary: "sitemap",
  };
  const nav = getPublicNavVisibility(anonPrincipal);

  const routes = [
    "/",
    "/how-it-works",
    "/event-management",
    "/contact",
    "/legal/privacy",
    "/legal/terms",
    "/legal/refunds",
    "/legal/cookies",
    "/legal/grievance",
  ];

  if (nav.about) routes.push("/about");
  if (nav.plans) routes.push("/plans");
  if (nav.faq) routes.push("/faq");
  if (nav.successStories) routes.push("/success-stories");

  return routes.map((route) => ({
    url: `${origin}${route}`,
    changeFrequency: route === "/" ? "weekly" : "monthly",
    priority: route === "/" ? 1 : 0.7,
  }));
}
