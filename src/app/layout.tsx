import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import ChatWidget from "@/components/ChatWidget";
import ReferralCapture from "@/components/ReferralCapture";
import CookieConsent from "@/components/CookieConsent";
import PwaPrompt from "@/components/PwaPrompt";
import LaunchSplash from "@/components/LaunchSplash";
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
  metadataBase: siteUrl(),
  title: {
    default: "Postbeam — Beam your videos to every platform",
    template: "%s · Postbeam",
  },
  description:
    "Upload a video once, then schedule or post it instantly to YouTube, TikTok, Instagram and Facebook. X and LinkedIn coming soon.",
  applicationName: "Postbeam",
  manifest: "/manifest.webmanifest?v=2",
  appleWebApp: {
    capable: true,
    title: "Postbeam",
    statusBarStyle: "black-translucent",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  icons: {
    icon: [{ url: "/icons/favicon-v2.png", type: "image/png", sizes: "64x64" }],
    shortcut: ["/icons/favicon-v2.png"],
    apple: [{ url: "/icons/apple-touch-icon-v2.png", type: "image/png", sizes: "180x180" }],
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

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

const themeScript = `(function(){try{var t=localStorage.getItem("postbeam-theme");if(t!=="dark"&&t!=="light"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";}if(t==="dark"){document.documentElement.classList.add("dark");}document.documentElement.style.colorScheme=t;}catch(e){document.documentElement.classList.add("dark");}})();`;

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
        <LaunchSplash />
        <ReferralCapture />
        <ChatWidget />
        <PwaPrompt />
        <CookieConsent />
      </body>
    </html>
  );
}
