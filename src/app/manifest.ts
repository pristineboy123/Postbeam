import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Postbeam",
    short_name: "Postbeam",
    description:
      "Beam your videos to every platform — schedule or post instantly to YouTube, TikTok, Instagram and Facebook. X and LinkedIn coming soon.",
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "en",
    categories: ["productivity", "social", "entertainment"],
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      {
        src: "/icons/icon-any-192-v2.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-any-512-v2.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-192-v2.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-512-v2.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
