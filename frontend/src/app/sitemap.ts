import type { MetadataRoute } from "next";
import { fetchBackendSsr } from "@/lib/backendClient";
import type { PublicNavVisibility } from "@/lib/contracts";
import { isTemporaryDeploymentMode } from "@/lib/deployment";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = (process.env.PUBLIC_ORIGIN ?? "https://lifepartner24.com").replace(/\/$/, "");
  if (isTemporaryDeploymentMode()) {
    return [
      "/",
      "/how-it-works",
      "/event-management",
      "/contact",
      "/about",
      "/plans",
      "/faq",
      "/legal/privacy",
      "/legal/terms",
      "/legal/cookies",
    ].map((route) => ({
      url: `${origin}${route}`,
      changeFrequency: route === "/" ? "weekly" : "monthly",
      priority: route === "/" ? 1 : 0.7,
    }));
  }

  let nav: PublicNavVisibility = {
    about: true,
    plans: true,
    faq: true,
    successStories: false,
  };
  try {
    const shell = await fetchBackendSsr<{ navVisibility: PublicNavVisibility }>(
      "/api/internal/ssr/shell",
    );
    nav = shell.navVisibility;
  } catch {
    // fallback if backend unavailable at build/crawl
  }

  const routes = [
    "/",
    "/how-it-works",
    "/event-management",
    "/contact",
    "/legal/privacy",
    "/legal/terms",
    "/legal/cookies",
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
