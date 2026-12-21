"use client";

/**
 * u/[handle]/page.tsx — the public link-in-bio page, at "/u/<handle>".
 *
 * One link a creator can put in every bio: avatar, name, bio,
 * buttons to their platform profiles, and their latest posted
 * videos. No sidebar — this page is for the creator's audience.
 *
 * Next.js 16: in a client page, `params` is a Promise, read with
 * React's use() (see node_modules/next/dist/docs — dynamic routes).
 *
 * PREVIEW HONESTY: there is no database yet, so this reads the
 * profile + posts saved in THIS browser (useProfile / usePosts).
 * Any handle shows that stored profile, labelled as a preview.
 * When accounts go live, only the data source changes.
 */

import Link from "next/link";
import { Suspense, use, useEffect } from "react";
import Avatar from "@/components/Avatar";
import PlatformIcon from "@/components/PlatformIcon";
import ThemeToggle from "@/components/ThemeToggle";
import { PLATFORMS, platformInfo, type PlatformId } from "@/lib/types";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";

/**
 * Build the public profile URL for a handle on each platform.
 * Handles may be typed with a leading "@" — strip it, and
 * URL-encode whatever is left so odd characters can't break out.
 */
function profileUrl(id: PlatformId, rawHandle: string): string {
  const handle = encodeURIComponent(rawHandle.trim().replace(/^@+/, ""));
  switch (id) {
    case "youtube":
      return `https://www.youtube.com/@${handle}`;
    case "tiktok":
      return `https://www.tiktok.com/@${handle}`;
    case "instagram":
      return `https://www.instagram.com/${handle}`;
    case "facebook":
      return `https://www.facebook.com/${handle}`;
    case "x":
      return `https://x.com/${handle}`;
    case "linkedin":
      return `https://www.linkedin.com/in/${handle}`;
  }
}

/** "21 Dec 2026" — friendly date for a posted video. */
function formatDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function LinkInBioInner({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  // Next 16 client pages: unwrap the params Promise with use().
  const { handle } = use(params);
  const profile = useProfile();
  const posts = usePosts();

  // Tab title follows the profile (client page: no metadata export).
  useEffect(() => {
    document.title = `${profile.name} (@${profile.username}) · Postbeam`;
  }, [profile.name, profile.username]);

  // Platform buttons, in the standard platform order, only for
  // handles the member actually filled in on their Profile page.
  const links = PLATFORMS.flatMap((platform) => {
    const socialHandle = profile.socialHandles[platform.id]?.trim();
    return socialHandle
      ? [{ platform, socialHandle, href: profileUrl(platform.id, socialHandle) }]
      : [];
  });

  // Latest posted videos, newest first (scheduled time, else created).
  const latestPosted = posts
    .filter((post) => post.status === "posted")
    .sort((a, b) =>
      (b.scheduledAt ?? b.createdAt).localeCompare(a.scheduledAt ?? a.createdAt),
    )
    .slice(0, 10);

  // Preview note: shown when the URL handle isn't the stored
  // profile's username, so nobody mistakes this for a real lookup.
  const isPreviewMismatch =
    handle.toLowerCase() !== profile.username.toLowerCase();

  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-50 dark:bg-black">
      <div aria-hidden className="landing-bg pointer-events-none absolute inset-0" />

      {/* Theme switch, top-right */}
      <div className="absolute right-5 top-5 z-10 sm:right-8 sm:top-8">
        <ThemeToggle />
      </div>

      <main className="relative mx-auto w-full max-w-md px-5 pb-16 pt-16 sm:pt-20">
        {/* Identity: avatar, name, @username, bio */}
        <header className="flex flex-col items-center text-center">
          <Avatar src={profile.avatarDataUrl} name={profile.name} size={96} />
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            {profile.name}
          </h1>
          <p className="mt-1 text-sm font-medium text-red-600 dark:text-red-400">
            @{profile.username}
          </p>
          {profile.bio.trim() && (
            <p className="mt-3 max-w-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {profile.bio}
            </p>
          )}
          <p className="mt-4 rounded-full border border-zinc-900/10 bg-white/60 px-3 py-1 text-[11px] font-medium text-zinc-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-400">
            {isPreviewMismatch
              ? `Preview — showing the profile saved in this browser (@${profile.username}), not a live lookup for @${handle}`
              : "Preview — this page reads the profile saved in this browser"}
          </p>
        </header>

        {/* Platform profile buttons */}
        {links.length > 0 ? (
          <nav aria-label={`${profile.name} on other platforms`} className="mt-9 space-y-3">
            {links.map(({ platform, socialHandle, href }) => (
              <a
                key={platform.id}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-4 rounded-3xl border border-zinc-900/10 bg-white/70 px-5 py-4 shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:border-red-500/40 hover:shadow-md dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.07]"
              >
                <PlatformIcon id={platform.id} size={32} />
                <span className="min-w-0 flex-1 text-left">
                  <span className="block font-semibold text-zinc-900 dark:text-white">
                    {platform.name}
                    {platform.comingSoon && (
                      <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 align-middle text-[10px] font-bold text-zinc-950">
                        Coming soon on Postbeam
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-sm text-zinc-500 dark:text-zinc-400">
                    @{socialHandle.replace(/^@+/, "")}
                  </span>
                </span>
                <span aria-hidden className="text-zinc-400">
                  →
                </span>
              </a>
            ))}
          </nav>
        ) : (
          <p className="mt-9 rounded-3xl border border-dashed border-zinc-900/15 px-5 py-6 text-center text-sm leading-relaxed text-zinc-500 dark:border-white/15 dark:text-zinc-400">
            No platform links yet — add your handles on the{" "}
            <Link
              href="/profile"
              className="font-medium text-red-600 underline decoration-red-500/50 underline-offset-4 hover:text-red-500 dark:text-red-400"
            >
              Profile page
            </Link>{" "}
            and they will appear here as buttons.
          </p>
        )}

        {/* Latest posted videos */}
        {latestPosted.length > 0 && (
          <section aria-label="Latest videos" className="mt-12">
            <h2 className="text-center text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500 dark:text-zinc-400">
              Latest videos
            </h2>
            <ul className="mt-5 space-y-3">
              {latestPosted.map((post) => (
                <li key={post.id}>
                  {/* href="#" for now: per-post public URLs arrive
                      when platform publishing connects (Phase 2). */}
                  <a
                    href="#"
                    className="block rounded-3xl border border-zinc-900/10 bg-white/70 px-5 py-4 backdrop-blur transition hover:border-red-500/40 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.07]"
                  >
                    <span className="block font-semibold leading-snug text-zinc-900 dark:text-white">
                      {post.title}
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        {post.platforms.map((id) => (
                          <PlatformIcon key={id} id={id} size={16} />
                        ))}
                        {post.platforms
                          .map((id) => platformInfo(id).name)
                          .join(" · ")}
                      </span>
                      {formatDate(post.scheduledAt ?? post.createdAt) && (
                        <span>{formatDate(post.scheduledAt ?? post.createdAt)}</span>
                      )}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Powered-by footer */}
        <footer className="mt-14 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-zinc-500 transition hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-white"
          >
            <Avatar name="Postbeam" size={20} />
            Powered by Postbeam
          </Link>
          <p className="mt-2 text-xs text-zinc-400 dark:text-zinc-500">
            Beam your videos to every platform
          </p>
        </footer>
      </main>
    </div>
  );
}

/** Suspense wrapper: Next 16 needs one around params access. */
export default function LinkInBioPage({ params }: { params: Promise<{ handle: string }> }) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md px-5 py-16 text-center text-sm text-zinc-500">Loading…</main>}>
      <LinkInBioInner params={params} />
    </Suspense>
  );
}
