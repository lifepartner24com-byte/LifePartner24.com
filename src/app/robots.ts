import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const origin = (process.env.PUBLIC_ORIGIN ?? "https://lifepartner24.com").replace(
    /\/$/,
    "",
  );
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/how-it-works", "/event-management", "/contact", "/legal/"],
        disallow: ["/account", "/account/", "/desk", "/desk/", "/login", "/api/"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
