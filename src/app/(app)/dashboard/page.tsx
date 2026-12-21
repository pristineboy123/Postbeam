"use client";

/**
 * page.tsx (in src/app) — the Dashboard, shown at "/".
 *
 * In Next.js, the folder structure IS the URL structure:
 *   src/app/page.tsx            →  /
 *   src/app/create/page.tsx     →  /create
 *   src/app/calendar/page.tsx   →  /calendar
 * That is called file-based routing.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { EmptyState, PostCard, StatCard } from "@/components/ui";
import Avatar from "@/components/Avatar";
import { deletePost } from "@/lib/store";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";
import { usePlan } from "@/lib/usePlan";
import { useToasts } from "@/components/Toasts";
import {
  connectedCount,
  DEFAULT_CONNECTIONS,
  loadConnections,
  type Connections,
} from "@/lib/connections";

/** A localStorage flag counts as set unless it says no. */
function flagIsSet(key: string): boolean {
  const value = window.localStorage.getItem(key);
  return value !== null && value !== "" && value !== "0" && value !== "false";
}

export default function DashboardPage() {
  const posts = usePosts();
  const profile = useProfile();
  const plan = usePlan();
  const { toast } = useToasts();
  // Browser-only values, loaded after mount. The checklist
  // starts "dismissed" so it never flashes for members who
  // already hid it.
  const [local, setLocal] = useState<{
    connections: Connections;
    onboardingDismissed: boolean;
    triedSuggestions: boolean;
  }>({
    connections: DEFAULT_CONNECTIONS,
    onboardingDismissed: true,
    triedSuggestions: false,
  });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is browser-only
    setLocal({
      connections: loadConnections(),
      onboardingDismissed: flagIsSet("postbeam-onboarding-dismissed"),
      // Set by the Create page when AI suggestions are tried.
      triedSuggestions: flagIsSet("postbeam-tried-suggestions"),
    });
  }, []);
  const connected = connectedCount(local.connections);

  const dismissOnboarding = () => {
    window.localStorage.setItem("postbeam-onboarding-dismissed", "1");
    setLocal((prev) => ({ ...prev, onboardingDismissed: true }));
    toast("Checklist hidden — you're all set here", "info");
  };

  // Split posts into the three groups the dashboard shows.
  // `.filter` keeps only the items where the test is true.
  const scheduled = posts
    .filter((p) => p.status === "scheduled")
    .sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
  const posted = posts.filter((p) => p.status === "posted");
  const drafts = posts.filter((p) => p.status === "draft");

  // Recent = newest first, whatever the status.
  const recent = [...posts]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 4);

  // Onboarding checklist. Example (seed) posts do not count
  // as "created" — only posts the member made themselves.
  const onboardingSteps = [
    {
      label: "Connect a channel",
      hint: "Link YouTube, TikTok, Instagram or Facebook",
      href: "/accounts",
      done: connected > 0,
    },
    {
      label: "Create your first post",
      hint: "Upload a video and pick your platforms",
      href: "/create",
      done: posts.some((p) => !p.id.startsWith("seed_")),
    },
    {
      label: "Schedule a post",
      hint: "Pick a date and time for it to go out",
      href: "/create",
      done: scheduled.length > 0,
    },
    {
      label: "Try AI suggestions",
      hint: "Let Beam suggest titles and captions on Create",
      href: "/create",
      done: local.triedSuggestions,
    },
    {
      label: "Choose a plan",
      hint: "Unlock more platforms and scheduled posts",
      href: "/billing",
      done: plan !== "free",
    },
  ];
  const onboardingDone = onboardingSteps.filter((s) => s.done).length;
  const onboardingComplete = onboardingDone === onboardingSteps.length;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        {/* Greeting with the member's profile picture.
            New members get the red Postbeam P by default. */}
        <header className="mb-8 flex items-center gap-4">
          <Avatar src={profile.avatarDataUrl} name={profile.name} size={56} />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              Welcome, {profile.name}
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Upload a video once. Schedule it or post it everywhere.
            </p>
          </div>
        </header>
        <Link
          href="/create"
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500"
        >
          + Create post
        </Link>
      </div>

      {/* Onboarding checklist — hidden once dismissed. When
          every step is done it becomes a congrats card, which
          the member can dismiss for good. */}
      {!local.onboardingDismissed &&
        (onboardingComplete ? (
          <section className="mb-6 rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.07] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-medium text-zinc-900 dark:text-white">
                  🎉 You&apos;re all set up!
                </h2>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Every getting-started step is done. Happy beaming!
                </p>
              </div>
              <button
                type="button"
                onClick={dismissOnboarding}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
              >
                Got it
              </button>
            </div>
          </section>
        ) : (
          <section className="mb-6 rounded-2xl border border-violet-400/25 bg-violet-400/[0.05] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-medium text-zinc-900 dark:text-white">
                  Get started with Postbeam
                </h2>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  {onboardingDone} of {onboardingSteps.length} steps done
                </p>
              </div>
              <button
                type="button"
                onClick={dismissOnboarding}
                aria-label="Dismiss getting started checklist"
                title="Dismiss"
                className="rounded-lg px-2 py-1 text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Progress bar */}
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={onboardingSteps.length}
              aria-valuenow={onboardingDone}
              aria-label="Getting started progress"
              className="mt-4 h-2 overflow-hidden rounded-full bg-zinc-900/10 dark:bg-white/10"
            >
              <div
                className="h-full rounded-full bg-violet-600 transition-all"
                style={{
                  width: `${(onboardingDone / onboardingSteps.length) * 100}%`,
                }}
              />
            </div>

            <ul className="mt-4 space-y-1">
              {onboardingSteps.map((step) => (
                <li key={step.label}>
                  <Link
                    href={step.href}
                    className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-zinc-900/5 dark:hover:bg-white/5"
                  >
                    <span
                      aria-hidden
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                        step.done
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-zinc-900/20 text-transparent dark:border-white/25"
                      }`}
                    >
                      ✓
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-sm font-medium ${
                          step.done
                            ? "text-zinc-500 line-through"
                            : "text-zinc-900 dark:text-white"
                        }`}
                      >
                        {step.label}
                        <span className="sr-only">
                          {step.done ? " (done)" : " (not done yet)"}
                        </span>
                      </span>
                      <span className="block truncate text-xs text-zinc-500">
                        {step.hint}
                      </span>
                    </span>
                    <span aria-hidden className="shrink-0 text-sm text-violet-700 dark:text-violet-300">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

      {/* Stats row */}
      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Scheduled" value={scheduled.length} hint="Waiting to go out" />
        <StatCard label="Posted" value={posted.length} hint="Already published" />
        <StatCard label="Drafts" value={drafts.length} hint="Saved, not scheduled" />
        <StatCard
          label="Connected accounts"
          value={connected}
          hint="Connect platforms in Phase 2"
        />
      </section>

      {/* Beam insights teaser — unlocks when a channel connects */}
      <section className="mt-6 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-medium text-zinc-900 dark:text-white">
              📊 Beam insights
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
              {connected > 0
                ? "Beam is reading your connected channel(s) — best posting times and per-post analytics now use your real data."
                : "Beam insights unlock when you connect a channel. The reading system is already installed: best posting times, views, likes, comments, shares and reposts will fill in automatically."}
            </p>
          </div>
          <Link
            href="/analytics"
            className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            View analytics →
          </Link>
        </div>
      </section>

      {/* Upcoming scheduled posts */}
      <section className="mt-10">
        <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-white">Upcoming</h2>
        {scheduled.length === 0 ? (
          <EmptyState
            icon="📅"
            title="Nothing scheduled yet"
            body="Create a post, pick your platforms, choose a date and time — it will show up here and on the calendar."
            ctaLabel="+ Schedule a post"
          />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {scheduled.map((post) => (
              <PostCard key={post.id} post={post} onDelete={deletePost} />
            ))}
          </div>
        )}
      </section>

      {/* Recent posts */}
      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">Recent posts</h2>
          <Link href="/posts" className="text-sm text-violet-700 dark:text-violet-300 hover:text-violet-800 dark:hover:text-violet-200">
            View all →
          </Link>
        </div>
        {recent.length === 0 ? (
          <EmptyState
            icon="🎬"
            title="No posts yet"
            body="Your newest posts will appear here. Create your first one and beam it everywhere."
          />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {recent.map((post) => (
              <PostCard key={post.id} post={post} onDelete={deletePost} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
