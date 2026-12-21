import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import ChatWidget from "@/components/ChatWidget";
import CookieConsent from "@/components/CookieConsent";
import PwaPrompt from "@/components/PwaPrompt";
import { ToastProvider } from "@/components/Toasts";
import { UpgradeProvider } from "@/components/UpgradeModal";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/**
 * Metadata — what search engines and social apps show.
 *
 * The red Postbeam "P" is the site icon everywhere: browser
 * tab, bookmarks, Google search results, and the preview
 * card when someone shares a Postbeam link (OpenGraph /
 * Twitter). The files src/app/icon.jpg, apple-icon.jpg and
 * opengraph-image.jpg are picked up by Next.js automatically;
 * the `icons` list below points at the same logo explicitly.
 *
 * Note: search engines only index a site once it is hosted
 * live on a real domain — localhost never appears in Google.
 * Once Postbeam is deployed, this metadata is what Google
 * will use for the title, description and logo.
 */
/** Tolerate a site URL pasted without https:// or with quotes. */
function siteUrl(): URL {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const withProtocol = raw
    ? /^https?:\/\//.test(raw)
      ? raw
      : `https://${raw}`
    : "http://localhost:3000";
  try {
    return new URL(withProtocol);
  } catch {
    return new URL("http://localhost:3000");
  }
}

export const metadata: Metadata = {
  // Absolute base for share/OG links. Set NEXT_PUBLIC_SITE_URL
  // to the live domain on Cloudflare (see .env.example);
  // falls back to localhost while developing.
  metadataBase: siteUrl(),
  title: {
    default: "Postbeam — Beam your videos to every platform",
    template: "%s · Postbeam",
  },
  description:
    "Upload a video once, then schedule or post it instantly to YouTube, TikTok, Instagram and Facebook. X and LinkedIn coming soon.",
  applicationName: "Postbeam",
  // PWA: installable app behaviour (manifest.ts has the icons).
  appleWebApp: {
    capable: true,
    title: "Postbeam",
    statusBarStyle: "black-translucent",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  icons: {
    icon: [{ url: "/postbeam-logo.jpg", type: "image/jpeg" }],
    shortcut: ["/postbeam-logo.jpg"],
    apple: [{ url: "/postbeam-logo.jpg", type: "image/jpeg" }],
  },
  openGraph: {
    title: "Postbeam — Beam your videos to every platform",
    description:
      "Upload a video once, then schedule or post it instantly to YouTube, TikTok, Instagram and Facebook. X and LinkedIn coming soon.",
    siteName: "Postbeam",
    type: "website",
    images: [
      {
        url: "/postbeam-logo.jpg",
        alt: "Postbeam logo — red geometric P",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "Postbeam — Beam your videos to every platform",
    description:
      "Upload a video once, then schedule or post it instantly to YouTube, TikTok, Instagram and Facebook. X and LinkedIn coming soon.",
    images: ["/postbeam-logo.jpg"],
  },
};

/** Browser chrome colour, matching each theme. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

/**
 * Runs before the page paints (inline, in <head>) so the
 * correct theme is applied instantly — no white flash.
 * Saved choice wins; first visit follows the system
 * preference; dark is the brand default.
 */
const themeScript = `(function(){try{var t=localStorage.getItem("postbeam-theme");if(t!=="dark"&&t!=="light"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";}if(t==="dark"){document.documentElement.classList.add("dark");}document.documentElement.style.colorScheme=t;}catch(e){document.documentElement.classList.add("dark");}})();`;

/**
 * RootLayout wraps EVERY page, so it only holds things that are
 * truly global: fonts, metadata and the theme.
 *
 * The sidebar does NOT live here. It lives in
 * src/app/(app)/layout.tsx, so it only appears on app pages
 * (dashboard, create, posts, calendar, accounts) — never on the
 * landing page. Folders in (parentheses) are "route groups":
 * they organise files without changing the URL.
 *
 * suppressHydrationWarning: the theme script adds the "dark"
 * class before React loads, so the server and browser HTML
 * differ on purpose — this tells React that is expected.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-zinc-50 font-sans text-zinc-900 antialiased dark:bg-zinc-950 dark:text-zinc-100">
        <ToastProvider>
          <UpgradeProvider>{children}</UpgradeProvider>
        </ToastProvider>
        {/* Beam, the chat assistant — floating bottom-right
            on EVERY page (landing + app). See ChatWidget.tsx
            and its rule-based brain in lib/bot.ts. */}
        <ChatWidget />
        {/* PWA install prompt + service worker (offline page),
            and the one-time cookie consent banner. */}
        <PwaPrompt />
        <CookieConsent />
      </body>
    </html>
  );
}
