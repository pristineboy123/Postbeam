import type { MetadataRoute } from "next";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://www.postbeamhq.com";
  return ["", "/privacy", "/terms", "/refunds", "/contact", "/security", "/status", "/changelog", "/developers"].map((p) => ({
    url: `${base}${p}`, lastModified: new Date(), changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.5,
  }));
}
