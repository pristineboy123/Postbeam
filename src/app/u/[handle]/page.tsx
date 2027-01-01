"use client";

import Link from "next/link";
import { Suspense, use, useEffect } from "react";
import Avatar from "@/components/Avatar";
import CopyrightLine from "@/components/CopyrightLine";
import PlatformIcon from "@/components/PlatformIcon";
import ThemeToggle from "@/components/ThemeToggle";
import { PLATFORMS, platformInfo, type PlatformId } from "@/lib/types";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";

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
    case "snapchat":
      return `https://www.snapchat.com/add/${handle}`;
  }
}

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
  const { handle } = use(params);
  const profile = useProfile();
  const posts = usePosts();

  useEffect(() => {
    document.title = `${profile.name} (@${profile.username}) · Postbeam`;
  }, [profile.name, profile.username]);

  const links = PLATFORMS.flatMap((platform) => {
    const socialHandle = profile.socialHandles[platform.id]?.trim();
    return socialHandle
      ? [{ platform, socialHandle, href: profileUrl(platform.id, socialHandle) }]
      : [];
  });

  const latestPosted = posts
    .filter((post) => post.status === "posted")
    .sort((a, b) =>
      (b.scheduledAt ?? b.createdAt).localeCompare(a.scheduledAt ?? a.createdAt),
    )
    .slice(0, 10);

  const isPreviewMismatch =
    handle.toLowerCase() !== profile.username.toLowerCase();

  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-50 dark:bg-black">
      <div aria-hidden className="landing-bg pointer-events-none absolute inset-0" />

      <div className="absolute right-5 top-5 z-10 sm:right-8 sm:top-8">
        <ThemeToggle />
      </div>

      <main className="relative mx-auto w-full max-w-md px-5 pb-16 pt-16 sm:pt-20">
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

        {latestPosted.length > 0 && (
          <section aria-label="Latest videos" className="mt-12">
            <h2 className="text-center text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500 dark:text-zinc-400">
              Latest videos
            </h2>
            <ul className="mt-5 space-y-3">
              {latestPosted.map((post) => (
                <li key={post.id}>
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
          <CopyrightLine className="mt-4 text-xs" />
        </footer>
      </main>
    </div>
  );
}

export default function LinkInBioPage({ params }: { params: Promise<{ handle: string }> }) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md px-5 py-16 text-center text-sm text-zinc-500">Loading…</main>}>
      <LinkInBioInner params={params} />
    </Suspense>
  );
}
