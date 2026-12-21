"use client";

/**
 * (marketing)/status/page.tsx — the Status page, at "/status".
 *
 * Public page, no sidebar. Honest status: Google sign-in and
 * YouTube/Facebook/Instagram/TikTok connections are wired;
 * publishing approvals and Stripe are still in progress.
 * X / LinkedIn coming soon.
 *
 * "use client" so the "last checked" time renders in the
 * visitor's browser (their timezone, no prerender mismatch).
 * Client pages can't export metadata, so we set the tab title
 * in an effect instead.
 */

import Image from "next/image";
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import MarketingFooter from "@/components/MarketingFooter";
import PlatformIcon from "@/components/PlatformIcon";
import ThemeToggle from "@/components/ThemeToggle";
import { PLATFORMS, type PlatformId } from "@/lib/types";

/** A status pill: green = working, amber = connecting, zinc = soon. */
function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: "ok" | "connecting" | "soon";
}) {
  const styles = {
    ok: "bg-emerald-500/15 text-emerald-700 ring-emerald-500/40 dark:text-emerald-300",
    connecting:
      "bg-amber-500/15 text-amber-700 ring-amber-500/40 dark:text-amber-300",
    soon: "bg-zinc-500/15 text-zinc-600 ring-zinc-500/30 dark:text-zinc-300",
  }[tone];
  const dot = {
    ok: "bg-emerald-500",
    connecting: "bg-amber-500",
    soon: "bg-zinc-400",
  }[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${styles}`}
    >
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

/** Postbeam's own systems and where each one stands. */
const SYSTEMS: {
  name: string;
  detail: string;
  label: string;
  tone: "ok" | "connecting" | "soon";
}[] = [
  {
    name: "Website & app preview",
    detail: "Landing page, dashboard, calendar, posts and profile are live in preview.",
    label: "Operational — preview",
    tone: "ok",
  },
  {
    name: "Scheduling queue",
    detail: "Create, draft and schedule posts in the app. Automatic publishing switches on with platform connections.",
    label: "Preview",
    tone: "connecting",
  },
  {
    name: "Sign-in (Google / Apple)",
    detail: "Google sign-in is live. Apple sign-in is coming soon. No passwords, ever.",
    label: "Google live",
    tone: "connecting",
  },
  {
    name: "Payments (Stripe)",
    detail: "Plans and pricing are set; Stripe billing is not connected yet, so nothing is charged in the preview.",
    label: "Connecting",
    tone: "connecting",
  },
  {
    name: "Platform connections",
    detail: "YouTube, Facebook + Instagram (one Meta login) and TikTok connect from Accounts. Publishing approvals (Meta App Review, TikTok audit) are still in progress.",
    label: "Connecting",
    tone: "connecting",
  },
];

/** Per-platform connection status, keyed by platform id. */
const PLATFORM_STATUS: Record<
  PlatformId,
  { label: string; tone: "ok" | "connecting" | "soon"; detail: string }
> = {
  youtube: {
    label: "OAuth ready",
    tone: "connecting",
    detail: "Connect from Accounts; Google may keep API uploads private until Postbeam is audited.",
  },
  tiktok: {
    label: "OAuth ready",
    tone: "connecting",
    detail: "Connect from Accounts. Until TikTok audits Postbeam, only app admins/testers can connect and API posts may stay private.",
  },
  instagram: {
    label: "OAuth ready",
    tone: "connecting",
    detail: "Connects through Meta with your Facebook Page; needs a professional Instagram account linked to the Page. App Review pending for public members.",
  },
  facebook: {
    label: "OAuth ready",
    tone: "connecting",
    detail: "Connect your Page (and linked Instagram) from Accounts. App Review pending for public members.",
  },
  x: {
    label: "Coming soon",
    tone: "soon",
    detail: "Paused while we work out X's per-post API costs.",
  },
  linkedin: {
    label: "Coming soon",
    tone: "soon",
    detail: "Waiting on LinkedIn developer approval for posting.",
  },
};

/**
 * The "last checked" moment, read once in the browser.
 * useSyncExternalStore with a null server snapshot means the
 * prerendered HTML says "Checking…" and the browser fills in
 * the visitor's own time after mount — no hydration mismatch.
 * The value is cached so getSnapshot stays stable.
 */
let checkedAtCache: string | null = null;
function getCheckedAt(): string {
  if (!checkedAtCache) {
    checkedAtCache = new Date().toLocaleString(undefined, {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return checkedAtCache;
}
const subscribeNever = () => () => {};
const getServerCheckedAt = () => null;

export default function StatusPage() {
  const checkedAt = useSyncExternalStore(
    subscribeNever,
    getCheckedAt,
    getServerCheckedAt,
  );

  useEffect(() => {
    document.title = "Status · Postbeam";
  }, []);

  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-50 dark:bg-black">
      <div aria-hidden className="landing-bg pointer-events-none absolute inset-0" />

      <div className="relative mx-auto w-full max-w-3xl px-5 pb-16 pt-8 sm:px-8">
        {/* Top bar: logo home link + theme switch */}
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-3">
            <Image
              src="/postbeam-logo.jpg"
              alt="Postbeam logo"
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-zinc-900/10 dark:ring-white/15"
            />
            <span className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white">
              Postbeam
            </span>
          </Link>
          <ThemeToggle />
        </div>

        <header className="mt-12">
          <h1 className="text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white sm:text-5xl">
            Status
          </h1>
          <p className="mt-4 leading-relaxed text-zinc-600 dark:text-zinc-400">
            Where Postbeam stands right now, honestly. We are in{" "}
            <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
              preview
            </strong>
            : the app works and you can plan your queue today, while sign-in,
            payments and automatic platform publishing are still being
            connected. Nothing below is dressed up as live before it is.
          </p>
          <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400" role="status">
            {checkedAt ? `Last checked ${checkedAt} (your time)` : "Checking…"}
          </p>
        </header>

        {/* Postbeam systems */}
        <section aria-label="Postbeam systems" className="mt-10">
          <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
            Postbeam systems
          </h2>
          <ul className="mt-4 divide-y divide-zinc-900/[0.06] overflow-hidden rounded-3xl border border-zinc-900/10 bg-white/60 dark:divide-white/[0.06] dark:border-white/10 dark:bg-white/[0.03]">
            {SYSTEMS.map((system) => (
              <li
                key={system.name}
                className="flex flex-wrap items-start justify-between gap-3 px-6 py-5"
              >
                <div className="min-w-0 max-w-md">
                  <p className="font-semibold text-zinc-900 dark:text-white">
                    {system.name}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {system.detail}
                  </p>
                </div>
                <StatusPill label={system.label} tone={system.tone} />
              </li>
            ))}
          </ul>
        </section>

        {/* Platform connections */}
        <section aria-label="Platform connections" className="mt-12">
          <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
            Platform connections
          </h2>
          <ul className="mt-4 divide-y divide-zinc-900/[0.06] overflow-hidden rounded-3xl border border-zinc-900/10 bg-white/60 dark:divide-white/[0.06] dark:border-white/10 dark:bg-white/[0.03]">
            {PLATFORMS.map((platform) => {
              const status = PLATFORM_STATUS[platform.id];
              return (
                <li
                  key={platform.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-6 py-5"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <PlatformIcon id={platform.id} size={36} />
                    <div className="min-w-0">
                      <p className="font-semibold text-zinc-900 dark:text-white">
                        {platform.name}
                      </p>
                      <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
                        {status.detail}
                      </p>
                    </div>
                  </div>
                  <StatusPill label={status.label} tone={status.tone} />
                </li>
              );
            })}
          </ul>
          <p className="mt-5 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
            Something not working, or a question about what is live?{" "}
            <Link
              href="/support"
              className="font-medium text-red-600 underline decoration-red-500/50 underline-offset-4 hover:text-red-500 dark:text-red-400"
            >
              Contact Support
            </Link>
            .
          </p>
        </section>

        <MarketingFooter />
      </div>
    </div>
  );
}
