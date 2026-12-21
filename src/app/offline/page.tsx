/**
 * offline/page.tsx — shown by the service worker (public/sw.js)
 * when a member opens Postbeam with no internet connection.
 * Static page, no sidebar: just the logo, a friendly message
 * and a retry button. Their posts are safe in the browser.
 */

import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "You're offline",
  description: "Postbeam needs an internet connection to load. Your saved posts are safe.",
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-5 py-16 text-center">
      <Image
        src="/postbeam-logo.jpg"
        alt="Postbeam logo"
        width={72}
        height={72}
        className="h-[72px] w-[72px] rounded-3xl object-cover ring-1 ring-zinc-900/10 dark:ring-white/15"
      />
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
        You&apos;re offline
      </h1>
      <p className="mt-3 max-w-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
        Postbeam couldn&apos;t reach the internet. Don&apos;t worry — your
        scheduled posts, drafts and profile are saved safely in this browser.
        Reconnect and try again.
      </p>
      <Link
        href="/dashboard"
        className="mt-6 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
      >
        Try again
      </Link>
      <p className="mt-4 text-xs text-zinc-500">
        Postbeam — beam your videos to every platform.
      </p>
    </main>
  );
}
