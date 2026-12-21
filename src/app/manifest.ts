import type { MetadataRoute } from "next";

/**
 * manifest.ts — the web app manifest (PWA install).
 * When someone installs Postbeam to their home screen, this
 * gives the app its name, colours and the red P icon, and tells
 * it to open straight into the dashboard like a real app.
 * Next.js serves it automatically at /manifest.webmanifest.
 * Icons are PNGs in public/ (192 + 512, plus a maskable 512
 * with safe padding for Android's circular crop).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Postbeam — Beam your videos to every platform",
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
    background_color: "#09090b",
    theme_color: "#e11d2e",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
