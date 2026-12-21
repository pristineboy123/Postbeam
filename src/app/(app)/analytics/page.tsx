"use client";

/**
 * analytics/page.tsx — per-post performance, at "/analytics".
 *
 * Views, likes, comments, shares and reposts for every post.
 * The reading system is pre-installed (src/lib/analytics.ts):
 * once a channel API connects, Beam pulls these numbers
 * automatically. Until then, example posts carry clearly
 * labelled SAMPLE metrics so the page can be explored —
 * sample data is never presented as real analytics.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader, StatusBadge } from "@/components/ui";
import PlatformIcon from "@/components/PlatformIcon";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";
import { PLATFORMS, type PlatformId, type PostMetrics } from "@/lib/types";
import {
  fetchYouTubeChannelData,
  formatMetric,
  postMetricList,
  summarizeMetrics,
  type YouTubeChannelData,
} from "@/lib/analytics";
import {
  connectedCount,
  loadConnections,
  type Connections,
  DEFAULT_CONNECTIONS,
} from "@/lib/connections";

type Filter = PlatformId | "all";

export default function AnalyticsPage() {
  const posts = usePosts();
  const profile = useProfile();
  const [filter, setFilter] = useState<Filter>("all");
  const [emailOpen, setEmailOpen] = useState(false);
  // "Now" only exists in the browser (pre-render rule).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only clock
    setNow(new Date());
  }, []);
  const [connections, setConnections] =
    useState<Connections>(DEFAULT_CONNECTIONS);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is browser-only
    setConnections(loadConnections());
  }, []);
  const anyConnected = connectedCount(connections) > 0;

  // Real YouTube channel data (server route; token never reaches
  // the browser). Null = not connected / reconnect needed.
  const [ytData, setYtData] = useState<YouTubeChannelData | null>(null);
  const [ytLoading, setYtLoading] = useState(true);
  const [ytRefreshing, setYtRefreshing] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchYouTubeChannelData()
      .then((data) => {
        if (!cancelled) setYtData(data?.stats ? data : null);
      })
      .catch(() => {
        if (!cancelled) setYtData(null);
      })
      .finally(() => {
        if (!cancelled) setYtLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function refreshYouTube() {
    setYtRefreshing(true);
    try {
      const data = await fetchYouTubeChannelData(true);
      setYtData(data?.stats ? data : null);
    } catch {
      setYtData(null);
    } finally {
      setYtRefreshing(false);
    }
  }

  const ytVideos = ytData?.videos ?? [];
  const ytRecentLikes = ytVideos.reduce((sum, v) => sum + v.likes, 0);
  const ytRecentComments = ytVideos.reduce((sum, v) => sum + v.comments, 0);
  const ytBestVideo =
    ytVideos.length > 0
      ? [...ytVideos].sort((a, b) => b.views - a.views)[0]
      : null;

  // One row per post, with metrics summed for the chosen filter.
  const rows = useMemo(() => {
    return posts
      .map((post) => {
        const list: PostMetrics[] =
          filter === "all"
            ? postMetricList(post)
            : post.metrics?.[filter]
              ? [post.metrics[filter] as PostMetrics]
              : [];
        return { post, totals: summarizeMetrics(list), hasMetrics: list.length > 0 };
      })
      .filter(
        ({ post }) => filter === "all" || post.platforms.includes(filter),
      )
      .sort((a, b) => b.totals.views - a.totals.views);
  }, [posts, filter]);

  const withMetrics = rows.filter((r) => r.hasMetrics);
  const grand = summarizeMetrics(
    withMetrics.flatMap(({ post }) =>
      filter === "all"
        ? postMetricList(post)
        : post.metrics?.[filter]
          ? [post.metrics[filter] as PostMetrics]
          : [],
    ),
  );
  const best = withMetrics[0] ?? null;
  const maxViews = Math.max(1, ...withMetrics.map((r) => r.totals.views));
  const showingSample = withMetrics.some(({ post }) => post.metricsSample);

  // --- Weekly summary: posted posts from the last 7 days --------
  const weekAgo = now ? now.getTime() - 7 * 24 * 60 * 60 * 1000 : null;
  const weeklyPosts =
    weekAgo === null
      ? []
      : posts.filter(
          (post) =>
            post.status === "posted" &&
            post.scheduledAt !== null &&
            new Date(post.scheduledAt).getTime() >= weekAgo,
        );
  const weeklyWithMetrics = weeklyPosts
    .map((post) => ({
      post,
      totals: summarizeMetrics(postMetricList(post)),
      hasMetrics: postMetricList(post).length > 0,
    }))
    .filter((r) => r.hasMetrics)
    .sort((a, b) => b.totals.views - a.totals.views);
  const weeklyTotals = summarizeMetrics(
    weeklyWithMetrics.flatMap(({ post }) => postMetricList(post)),
  );
  const weeklyBest = weeklyWithMetrics[0] ?? null;
  const weeklySample = weeklyWithMetrics.some(({ post }) => post.metricsSample);
  // Any metrics at all (unfiltered) — drives the empty state.
  const anyMetrics = posts.some((post) => postMetricList(post).length > 0);

  const summaryCards: [string, string, number][] = [
    ["👁", "Total views", grand.views],
    ["❤", "Likes", grand.likes],
    ["💬", "Comments", grand.comments],
    ["↗", "Shares", grand.shares],
    ["🔁", "Reposts", grand.reposts],
  ];

  return (
    <div>
      <PageHeader
        title="Analytics"
        subtitle="Views, likes, comments, shares and reposts for every post."
      />

      {/* Real YouTube channel stats, read live through the API */}
      <section className="mb-8 rounded-2xl border border-red-500/25 bg-red-500/[0.04] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <PlatformIcon id="youtube" size={34} />
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                Your YouTube channel
                {ytData?.stats && (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                    Live data
                  </span>
                )}
              </h2>
              <p className="truncate text-xs text-zinc-500">
                {ytLoading
                  ? "Reading your channel…"
                  : ytData?.channel
                    ? `${ytData.channel.title}${ytData.channel.handle ? ` · ${ytData.channel.handle}` : ""}`
                    : "Connect YouTube on Accounts and Beam will read your real channel numbers here."}
              </p>
            </div>
          </div>
          {ytData?.stats ? (
            <button
              type="button"
              onClick={refreshYouTube}
              disabled={ytRefreshing}
              className="rounded-xl border border-red-500/30 px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-500/10 disabled:cursor-wait disabled:opacity-60 dark:text-red-300"
            >
              {ytRefreshing ? "Refreshing…" : "↻ Refresh"}
            </button>
          ) : (
            !ytLoading && (
              <Link
                href="/accounts"
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500"
              >
                Connect YouTube →
              </Link>
            )
          )}
        </div>

        {ytLoading ? (
          <p className="mt-5 text-sm text-zinc-500">
            Checking your YouTube connection…
          </p>
        ) : ytData?.stats ? (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {(
                [
                  ["👥 Subscribers", ytData.stats.followers],
                  ["👁 Total views", ytData.stats.totalViews],
                  ["🎬 Videos", ytData.stats.postCount],
                  ["❤ Recent likes", ytRecentLikes],
                  ["💬 Recent comments", ytRecentComments],
                  [
                    "⚡ Recent engagement",
                    ytVideos.reduce((sum, v) => sum + v.views, 0) > 0
                      ? Math.round(
                          ((ytRecentLikes + ytRecentComments) /
                            ytVideos.reduce((sum, v) => sum + v.views, 0)) *
                            1000,
                        ) / 10
                      : 0,
                  ],
                ] as [string, number][]
              ).map(([label, value], index) => (
                <div
                  key={label}
                  className="rounded-xl border border-zinc-900/10 bg-white/60 p-3 dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    {label}
                  </p>
                  <p className="mt-0.5 text-xl font-semibold text-zinc-900 dark:text-white">
                    {index === 5 ? `${value}%` : formatMetric(value)}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              Recent likes/comments/engagement cover your latest{" "}
              {ytVideos.length} uploads. YouTube does not expose share
              counts through this API.
            </p>

            {ytBestVideo && (
              <p className="mt-4 text-sm text-zinc-700 dark:text-zinc-300">
                🏆 Best recent video:{" "}
                <a
                  href={`https://www.youtube.com/watch?v=${ytBestVideo.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-zinc-900 underline-offset-2 hover:underline dark:text-white"
                >
                  {ytBestVideo.title}
                </a>{" "}
                — 👁 {formatMetric(ytBestVideo.views)} views · ❤{" "}
                {formatMetric(ytBestVideo.likes)} · 💬{" "}
                {formatMetric(ytBestVideo.comments)}
              </p>
            )}

            {ytVideos.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-xl border border-zinc-900/10 dark:border-white/10">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-zinc-900/10 bg-zinc-900/[0.03] text-xs uppercase tracking-wide text-zinc-500 dark:border-white/10 dark:bg-white/[0.03]">
                      <th className="px-4 py-3 font-medium">Recent video</th>
                      <th className="px-4 py-3 font-medium">Published</th>
                      <th className="px-4 py-3 font-medium">👁 Views</th>
                      <th className="px-4 py-3 font-medium">❤ Likes</th>
                      <th className="px-4 py-3 font-medium">💬 Comments</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ytVideos.slice(0, 10).map((video) => (
                      <tr
                        key={video.id}
                        className="border-b border-zinc-900/[0.06] last:border-0 dark:border-white/[0.06]"
                      >
                        <td className="max-w-[320px] truncate px-4 py-3">
                          <a
                            href={`https://www.youtube.com/watch?v=${video.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-zinc-900 underline-offset-2 hover:underline dark:text-zinc-100"
                          >
                            {video.title}
                          </a>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-zinc-600 dark:text-zinc-400">
                          {new Date(video.publishedAt).toLocaleDateString(
                            undefined,
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            },
                          )}
                        </td>
                        <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">
                          {formatMetric(video.views)}
                        </td>
                        <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">
                          {formatMetric(video.likes)}
                        </td>
                        <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">
                          {formatMetric(video.comments)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <p className="mt-5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            No live YouTube data yet. If you already connected, your
            Google test login may have expired — reconnect on the
            Accounts page and refresh here.
          </p>
        )}
      </section>

      {!anyConnected && !ytData && !ytLoading && (
        <div className="mb-6 rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] p-5">
          <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            <strong className="text-amber-800 dark:text-amber-200">
              Sample data —
            </strong>{" "}
            connect your channels and Beam will pull your real views, likes,
            comments, shares and reposts automatically. The numbers below are
            on example posts only, so you can see how this page will look.
          </p>
          <Link
            href="/accounts"
            className="mt-3 inline-block rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            Connect a channel →
          </Link>
        </div>
      )}

      <h2 className="mb-1 text-sm font-semibold text-zinc-900 dark:text-white">
        Posts tracked in Postbeam
      </h2>
      <p className="mb-4 text-xs text-zinc-500">
        Your scheduled/posted queue below. Example posts keep their
        clearly labelled sample metrics until real platform numbers
        are matched to them.
      </p>

      {/* Platform filter */}
      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFilter("all")}
          aria-pressed={filter === "all"}
          className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
            filter === "all"
              ? "border-zinc-900/30 bg-zinc-900/[0.07] text-zinc-900 dark:border-white/30 dark:bg-white/[0.07] dark:text-white"
              : "border-zinc-900/10 text-zinc-600 hover:bg-zinc-900/[0.03] dark:border-white/10 dark:text-zinc-400 dark:hover:bg-white/[0.03]"
          }`}
        >
          All platforms
        </button>
        {PLATFORMS.map((platform) => (
          <button
            key={platform.id}
            type="button"
            disabled={platform.comingSoon}
            title={platform.comingSoon ? `${platform.name} is coming soon` : undefined}
            onClick={() => setFilter(platform.id)}
            aria-pressed={filter === platform.id}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${platform.comingSoon ? "cursor-not-allowed opacity-55 grayscale " : ""}${
              filter === platform.id
                ? "border-zinc-900/30 bg-zinc-900/[0.07] text-zinc-900 dark:border-white/30 dark:bg-white/[0.07] dark:text-white"
                : "border-zinc-900/10 text-zinc-600 hover:bg-zinc-900/[0.03] dark:border-white/10 dark:text-zinc-400 dark:hover:bg-white/[0.03]"
            }`}
          >
            <PlatformIcon id={platform.id} size={18} />
            {platform.name}
            {platform.comingSoon && (
              <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                Coming soon
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Summary cards */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {summaryCards.map(([icon, label, value]) => (
          <div
            key={label}
            className="rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              {icon} {label}
            </p>
            <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-white">
              {formatMetric(value)}
            </p>
          </div>
        ))}
        <div className="rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            ⚡ Engagement rate
          </p>
          <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-white">
            {grand.engagementRate}%
          </p>
        </div>
      </section>
      {showingSample && (
        <p className="mt-2 text-xs text-zinc-500">
          Totals above include sample metrics from example posts.
        </p>
      )}

      {/* Weekly summary (last 7 days) */}
      {anyMetrics ? (
        <section className="mt-8 rounded-2xl border border-violet-500/25 bg-violet-500/[0.04] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                📬 Weekly summary
                {weeklySample && (
                  <span className="ml-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    Sample data
                  </span>
                )}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Last 7 days · {weeklyPosts.length}{" "}
                {weeklyPosts.length === 1 ? "post" : "posts"} published
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEmailOpen(true)}
              className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-500"
            >
              Preview weekly email
            </button>
          </div>

          {weeklyWithMetrics.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
              No posts with metrics in the last 7 days yet. Post something
              and next week&apos;s summary will fill in here.
            </p>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ["👁 Views", weeklyTotals.views],
                    ["❤ Likes", weeklyTotals.likes],
                    ["💬 Comments", weeklyTotals.comments],
                    ["↗ Shares", weeklyTotals.shares],
                  ] as [string, number][]
                ).map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-zinc-900/10 bg-white/60 p-3 dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">{label}</p>
                    <p className="mt-0.5 text-xl font-semibold text-zinc-900 dark:text-white">
                      {formatMetric(value)}
                    </p>
                  </div>
                ))}
              </div>
              {weeklyBest && (
                <p className="mt-4 text-sm text-zinc-700 dark:text-zinc-300">
                  🏆 Best post this week:{" "}
                  <strong className="text-zinc-900 dark:text-white">
                    {weeklyBest.post.title}
                  </strong>{" "}
                  — 👁 {formatMetric(weeklyBest.totals.views)} views
                  {weeklyBest.post.metricsSample ? " (sample)" : ""}
                </p>
              )}
            </>
          )}
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            Honest note: the weekly email itself sends once the backend +
            email service are connected. Your preference is currently{" "}
            <strong>
              {profile.notifications.weeklySummary ? "on" : "off"}
            </strong>{" "}
            — change it any time on the{" "}
            <Link href="/profile" className="underline underline-offset-2">
              Profile page
            </Link>
            .
          </p>
        </section>
      ) : (
        <section className="mt-8 rounded-2xl border border-dashed border-zinc-900/15 p-8 text-center dark:border-white/15">
          <p className="text-3xl" aria-hidden>
            📊
          </p>
          <p className="mt-2 font-medium text-zinc-900 dark:text-white">
            No analytics yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500">
            Once you have posted videos and your channels are connected,
            Beam will show views, likes, comments and shares here — plus a
            weekly summary email.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link
              href="/create"
              className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500"
            >
              + Create post
            </Link>
            <Link
              href="/accounts"
              className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
            >
              Connect a channel
            </Link>
          </div>
        </section>
      )}

      {/* Best post highlight */}
      {best && (
        <section className="mt-8 rounded-2xl border border-red-500/25 bg-red-500/[0.05] p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">
            🏆 Best post{best.post.metricsSample ? " (sample)" : ""}
          </p>
          <p className="mt-1 font-semibold text-zinc-900 dark:text-white">
            {best.post.title}
          </p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            👁 {formatMetric(best.totals.views)} views · ❤{" "}
            {formatMetric(best.totals.likes)} · 💬{" "}
            {formatMetric(best.totals.comments)} · ↗{" "}
            {formatMetric(best.totals.shares)} · 🔁{" "}
            {formatMetric(best.totals.reposts)} · ⚡{" "}
            {best.totals.engagementRate}% engagement
          </p>
        </section>
      )}

      {/* Views bar chart (simple CSS bars) */}
      {withMetrics.length > 0 && (
        <section className="mt-8 rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-5 dark:border-white/10 dark:bg-white/[0.03]">
          <h2 className="mb-4 text-sm font-semibold text-zinc-900 dark:text-white">
            Views per post
          </h2>
          <div className="space-y-3">
            {withMetrics.map(({ post, totals }) => (
              <div key={post.id} className="flex items-center gap-3">
                <span className="w-40 shrink-0 truncate text-xs text-zinc-600 dark:text-zinc-400 sm:w-56">
                  {post.title}
                </span>
                <div className="h-4 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-900/[0.06] dark:bg-white/[0.06]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-red-600 to-rose-400"
                    style={{
                      width: `${Math.max(2, (totals.views / maxViews) * 100)}%`,
                    }}
                  />
                </div>
                <span className="w-14 shrink-0 text-right text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  {formatMetric(totals.views)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Per-post table */}
      <section className="mt-8 overflow-x-auto rounded-2xl border border-zinc-900/10 dark:border-white/10">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-900/10 bg-zinc-900/[0.03] text-xs uppercase tracking-wide text-zinc-500 dark:border-white/10 dark:bg-white/[0.03]">
              <th className="px-4 py-3 font-medium">Post</th>
              <th className="px-4 py-3 font-medium">👁 Views</th>
              <th className="px-4 py-3 font-medium">❤ Likes</th>
              <th className="px-4 py-3 font-medium">💬 Comments</th>
              <th className="px-4 py-3 font-medium">↗ Shares</th>
              <th className="px-4 py-3 font-medium">🔁 Reposts</th>
              <th className="px-4 py-3 font-medium">⚡ Engagement</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ post, totals, hasMetrics }) => (
              <tr
                key={post.id}
                className="border-b border-zinc-900/[0.06] last:border-0 dark:border-white/[0.06]"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="flex gap-1">
                      {post.platforms.map((id) => (
                        <PlatformIcon key={id} id={id} size={16} />
                      ))}
                    </span>
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                      {post.title}
                    </span>
                    <StatusBadge status={post.status} />
                    {post.metricsSample && (
                      <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        Sample
                      </span>
                    )}
                  </div>
                </td>
                {hasMetrics ? (
                  <>
                    <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">{formatMetric(totals.views)}</td>
                    <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">{formatMetric(totals.likes)}</td>
                    <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">{formatMetric(totals.comments)}</td>
                    <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">{formatMetric(totals.shares)}</td>
                    <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">
                      {totals.reposts > 0 ? formatMetric(totals.reposts) : "—"}
                    </td>
                    <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">{totals.engagementRate}%</td>
                  </>
                ) : (
                  <td colSpan={6} className="px-4 py-3 text-xs text-zinc-500">
                    Metrics appear after posting + channel connection
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="p-6 text-sm text-zinc-500">
            No posts for this platform yet. Create one and Beam will track it
            here once your channel is connected.
          </p>
        )}
      </section>

      {/* Weekly email preview — exactly how the email will look */}
      {emailOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Weekly summary email preview"
          onClick={() => setEmailOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-zinc-900/10 bg-zinc-100 p-4 shadow-2xl dark:border-white/10 dark:bg-zinc-900 sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-zinc-900 dark:text-white">
                  Weekly email preview
                </h2>
                <p className="text-xs text-zinc-500">
                  Preview only — emails send when the backend + email
                  service are connected.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmailOpen(false)}
                aria-label="Close"
                className="rounded-lg px-2 py-1 text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* The email itself (always light, like a real inbox) */}
            <div className="overflow-hidden rounded-2xl bg-white text-zinc-900 shadow">
              <div className="border-b border-zinc-100 px-6 py-4 text-sm">
                <p>
                  <span className="text-zinc-500">From:</span>{" "}
                  <strong>Postbeam</strong> &lt;hello@postbeam.com&gt;
                </p>
                <p className="mt-1">
                  <span className="text-zinc-500">Subject:</span>{" "}
                  <strong>
                    Your week on Postbeam: {formatMetric(weeklyTotals.views)}{" "}
                    views{weeklySample ? " (sample)" : ""} 📬
                  </strong>
                </p>
              </div>
              <div className="px-6 py-6">
                <p className="text-2xl font-extrabold text-red-600">Postbeam</p>
                <p className="mt-4 text-base">
                  Hi {profile.name || "there"} 👋
                </p>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                  Here is how your videos did in the last 7 days —{" "}
                  {weeklyPosts.length}{" "}
                  {weeklyPosts.length === 1 ? "post" : "posts"} published.
                  {weeklySample &&
                    " (These are sample numbers from example posts.)"}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  {(
                    [
                      ["👁 Views", weeklyTotals.views],
                      ["❤ Likes", weeklyTotals.likes],
                      ["💬 Comments", weeklyTotals.comments],
                      ["↗ Shares", weeklyTotals.shares],
                    ] as [string, number][]
                  ).map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-zinc-50 p-4">
                      <p className="text-xs text-zinc-500">{label}</p>
                      <p className="mt-0.5 text-2xl font-bold">
                        {formatMetric(value)}
                      </p>
                    </div>
                  ))}
                </div>
                {weeklyBest ? (
                  <div className="mt-5 rounded-xl bg-red-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-red-600">
                      🏆 Best post this week
                    </p>
                    <p className="mt-1 font-semibold">{weeklyBest.post.title}</p>
                    <p className="mt-0.5 text-sm text-zinc-600">
                      👁 {formatMetric(weeklyBest.totals.views)} views · ❤{" "}
                      {formatMetric(weeklyBest.totals.likes)} · ⚡{" "}
                      {weeklyBest.totals.engagementRate}% engagement
                    </p>
                  </div>
                ) : (
                  <p className="mt-5 text-sm text-zinc-600">
                    No posts with metrics this week — your next video could
                    be the one. 🚀
                  </p>
                )}
                <span className="mt-6 inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white">
                  Open Postbeam
                </span>
                <p className="mt-6 border-t border-zinc-100 pt-4 text-xs leading-relaxed text-zinc-400">
                  You are getting this because weekly summaries are{" "}
                  {profile.notifications.weeklySummary ? "on" : "off"} in
                  your Postbeam profile. Turn them off any time in Profile
                  → Notifications.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
