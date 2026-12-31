"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EmptyState, PostCard, StatCard } from "@/components/ui";
import Avatar from "@/components/Avatar";
import YearlyPromoBanner from "@/components/YearlyPromoBanner";
import { deletePost } from "@/lib/store";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";
import { usePlan } from "@/lib/usePlan";
import { useToasts } from "@/components/Toasts";
import { useSession } from "@/lib/useSession";
import { useXCredits } from "@/lib/useXCredits";
import { planInfo } from "@/lib/plan";
import { grantCountdown } from "@/lib/planGrant";
import {
  connectedCount,
  DEFAULT_CONNECTIONS,
  loadConnections,
  type Connections,
} from "@/lib/connections";

function flagIsSet(key: string): boolean {
  const value = window.localStorage.getItem(key);
  return value !== null && value !== "" && value !== "0" && value !== "false";
}

export default function DashboardPage() {
  const posts = usePosts();
  const profile = useProfile();
  const plan = usePlan();
  const { toast } = useToasts();
  const session = useSession();
  const [dismissedNotices, setDismissedNotices] = useState<string[]>([]);
  // Live balance: polls while visible + refreshes on focus/return, so a
  // purchase or admin adjustment shows without a hard refresh.
  const { xCredits } = useXCredits();
  const notices = (session?.notices ?? []).filter((n) => !dismissedNotices.includes(n.id));
  const dismissNotice = (id: string) => {
    setDismissedNotices((prev) => [...prev, id]);
    void fetch("/api/notices/read", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ noticeId: id }),
    }).catch(() => {});
  };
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
      triedSuggestions: flagIsSet("postbeam-tried-suggestions"),
    });
  }, []);
  const connected = connectedCount(local.connections);

  const dismissOnboarding = () => {
    window.localStorage.setItem("postbeam-onboarding-dismissed", "1");
    setLocal((prev) => ({ ...prev, onboardingDismissed: true }));
    toast("Checklist hidden — you're all set here", "info");
  };

  const scheduled = posts
    .filter((p) => p.status === "scheduled")
    .sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
  const posted = posts.filter((p) => p.status === "posted");
  const drafts = posts.filter((p) => p.status === "draft");
  const manual = posts.filter((p) => p.status === "manual");

  const recent = [...posts]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 4);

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
      done: posts.length > 0,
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
      {notices.map((notice) => (
        <section key={notice.id} className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-sky-400/30 bg-sky-400/[0.08] p-4" role="status">
          <div>
            <p className="font-semibold text-zinc-900 dark:text-white">📣 {notice.title}</p>
            <p className="mt-1 whitespace-pre-line text-sm text-zinc-700 dark:text-zinc-300">{notice.body}</p>
          </div>
          <button type="button" onClick={() => dismissNotice(notice.id)} aria-label="Dismiss notice"
            className="shrink-0 rounded-lg border border-zinc-900/15 px-2.5 py-1 text-xs font-medium dark:border-white/15">
            Dismiss
          </button>
        </section>
      ))}
      {(session?.planSource === "granted" || session?.planSource === "referral" || session?.planSource === "prepaid") && (
        <section className="mb-4 rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.08] p-4" role="status">
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            🎉 You&apos;re on <strong>{planInfo(plan).name}</strong>
            {session.planUntil
              ? <> until <strong>{new Date(session.planUntil).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</strong> ({grantCountdown(session.planUntil)}){session.planSource === "prepaid" ? <>, then pay again in Billing to renew — regional payments do not auto-renew.</> : <>, then you return to your previous plan automatically.</>}</>
              : <> — included for you, no charge.</>}
          </p>
        </section>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <header className="mb-8 flex items-center gap-4">
          <Avatar src={profile.avatarDataUrl} name={profile.name} size={56} />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              Welcome{profile.name ? `, ${profile.name}` : ""}
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Upload a video once. Schedule it or post it everywhere.
            </p>
          </div>
        </header>
        <div className="-mt-3 mb-6 flex w-full flex-wrap items-stretch justify-center gap-3 sm:mb-0 sm:mt-0 sm:w-auto sm:justify-start">
          <Link
            href="/billing#x-credits"
            className="order-2 self-start rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500 sm:order-1"
          >
            {xCredits ? xCredits.balance : "—"} credits
          </Link>
          <Link
            href="/create"
            className="order-1 self-start rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500 sm:order-2"
          >
            + Create post
          </Link>
        </div>
      </div>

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

      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Scheduled" value={scheduled.length} hint="Waiting to go out" accent="amber" />
        <StatCard label="Posted" value={posted.length} hint="Already published" accent="emerald" />
        <StatCard label="Drafts" value={drafts.length} hint="Saved, not scheduled" accent="violet" />
        <StatCard
          label="Connected accounts"
          value={connected}
          hint="YouTube, TikTok, Instagram, Facebook"
          accent="sky"
        />
      </section>

      <YearlyPromoBanner session={session} className="mt-6" />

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

      {manual.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-white">
            📘 Ready to share to Facebook ({manual.length})
          </h2>
          <div className="grid gap-4 xl:grid-cols-2">
            {manual.map((post) => (
              <PostCard key={post.id} post={post} onDelete={deletePost} />
            ))}
          </div>
        </section>
      )}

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
