import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://coinlens.ai";
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/proof`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/results`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE}/signup`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE}/login`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];
}
