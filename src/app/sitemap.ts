import type { MetadataRoute } from "next";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://www.postbeamhq.com";
  return ["", "/privacy", "/terms", "/security", "/status", "/changelog"].map((p) => ({
    url: `${base}${p}`, lastModified: new Date(), changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.5,
  }));
}
