import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://coinlens.ai";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/results", "/proof", "/login", "/signup"], disallow: ["/api/", "/settings", "/portfolio", "/journal", "/auth/"] }],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
