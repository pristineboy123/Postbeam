/**
 * analytics.ts — Beam's channel-reading system, PRE-INSTALLED.
 *
 * Pristine's requirement: when a user connects a social media
 * API later, Postbeam must AUTOMATICALLY start reading the
 * account (best posting times, top posts, audience hours) —
 * without asking for a new file or a new build then.
 *
 * So the whole pipeline already exists:
 *
 *   Connections (connections.ts)
 *        │  which accounts are linked?
 *        ▼
 *   Adapters (this file, one per platform)
 *        │  fetch account stats + recent posts + audience hours
 *        ▼
 *   Insights engine (analyzePosts, this file)
 *        │  weekday×hour heatmap, best slots, top-post patterns
 *        ▼
 *   Best time (bestTime.ts) + UI badges
 *           real channel data blended in, badge flips to
 *           "Based on your channel analytics"
 *
 * TODAY: YouTube is connected through a server route that holds
 * the OAuth token (never in localStorage — see connections.ts).
 * Its adapter reads real channel/video statistics. Other
 * platforms honestly return null until their APIs connect, and
 * best-time falls back to platform peak research + history.
 *
 * OAuth scopes needed per platform (request at connect time):
 *   YouTube   youtube.upload + youtube.readonly
 *             (yt-analytics.readonly can be added later)
 *   TikTok    user.info.basic + user.info.stats + video.list
 *   Instagram instagram_basic + instagram_manage_insights
 *   Facebook  pages_read_engagement + read_insights
 *   X         tweet.read + tweet.write + users.read + offline.access
 *             (posting also needs paid/tiered X API access)
 *   LinkedIn  w_member_social (profile) / w_organization_social
 *             (Company Page) + r_organization_social (analytics)
 * Later, a background job (cron) refreshes this daily so
 * recommendations stay fresh without the user opening the app.
 */

import type { PlatformId, PostMetrics, ScheduledPost } from "./types";
import { loadConnections, isConnected, type Connections } from "./connections";
import { recommendBestTimes, type BestTimeResult } from "./bestTime";

// ------------------------------------------------------------------
// 1. The shapes every platform's data is translated into
// ------------------------------------------------------------------

/** One published post/video on a connected channel. */
export interface ChannelPost {
  platform: PlatformId;
  id: string;
  title: string;
  /** ISO moment it was published. */
  publishedAt: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  /** Only where the platform supports reposts; else undefined. */
  reposts?: number;
  /** Instagram saves; else undefined. X replies map to comments,
   *  LinkedIn reactions map to likes (see types.ts PostMetrics). */
  saves?: number;
}

/** Headline numbers for a connected account. */
export interface AccountStats {
  platform: PlatformId;
  handle: string;
  followers: number;
  totalViews: number;
  postCount: number;
}

/**
 * When the audience is active: heatmap[weekday][hour] 0–100.
 * Some platforms expose this directly (YouTube Analytics,
 * Instagram insights); where they don't, analyzePosts() builds
 * the same shape from post performance instead.
 */
export type AudienceHeatmap = number[][];

// ------------------------------------------------------------------
// 2. The adapter interface — one per platform
// ------------------------------------------------------------------

export interface AnalyticsAdapter {
  platform: PlatformId;
  /** Null = not connected / no data yet. Never fake numbers. */
  fetchAccountStats(): Promise<AccountStats | null>;
  fetchRecentPosts(limit?: number): Promise<ChannelPost[] | null>;
  fetchAudienceActiveHours(): Promise<AudienceHeatmap | null>;
}

/**
 * Builds an adapter that honestly reports "not connected".
 * PHASE 2: replace the three null returns with real API calls
 * through a server route that holds the OAuth token, e.g.
 *   const res = await fetch(`/api/analytics/${platform}/posts`);
 * The server route does the platform API call; the browser
 * never sees the token.
 */
function notConnectedAdapter(platform: PlatformId): AnalyticsAdapter {
  return {
    platform,
    async fetchAccountStats() {
      return null;
    },
    async fetchRecentPosts() {
      return null;
    },
    async fetchAudienceActiveHours() {
      return null;
    },
  };
}

/** Safe channel display data returned by /api/youtube/channel. */
export interface YouTubeChannelData {
  connected?: boolean;
  connectedAt?: string;
  channel?: {
    title: string;
    handle: string | null;
    thumbnailUrl: string | null;
    subscriberCount: number | null;
    videoCount: number | null;
    viewCount: number | null;
  };
  stats?: AccountStats;
  videos?: ChannelPost[];
}

type YouTubeChannelApiResponse = YouTubeChannelData;

let youtubeCache: {
  expiresAt: number;
  data: YouTubeChannelApiResponse | null;
} | null = null;

/**
 * Read YouTube through Postbeam's server route. The browser
 * never sees the OAuth token; it only receives channel stats
 * and recent-video numbers. Cached briefly so Dashboard,
 * Analytics and best-time do not spend API quota repeatedly.
 */
export async function fetchYouTubeChannelData(
  forceRefresh = false,
): Promise<YouTubeChannelData | null> {
  if (!forceRefresh && youtubeCache && youtubeCache.expiresAt > Date.now()) {
    return youtubeCache.data;
  }
  try {
    const response = await fetch("/api/youtube/channel", {
      cache: "no-store",
    });
    const data = response.ok
      ? ((await response.json()) as YouTubeChannelApiResponse)
      : null;
    youtubeCache = { expiresAt: Date.now() + 60_000, data };
    return data;
  } catch {
    return null;
  }
}

const youtubeAdapter: AnalyticsAdapter = {
  platform: "youtube",
  async fetchAccountStats() {
    return (await fetchYouTubeChannelData())?.stats ?? null;
  },
  async fetchRecentPosts(limit = 25) {
    const videos = (await fetchYouTubeChannelData())?.videos;
    return videos ? videos.slice(0, limit) : null;
  },
  async fetchAudienceActiveHours() {
    // Built from recent-post performance by analyzePosts() until
    // the YouTube Analytics API is enabled and reconnected.
    return null;
  },
};

/** Registry: the one place adapters are plugged in. */
export const ANALYTICS_ADAPTERS: Record<PlatformId, AnalyticsAdapter> = {
  youtube: youtubeAdapter,
  tiktok: notConnectedAdapter("tiktok"), // ← implement in Phase 2
  instagram: notConnectedAdapter("instagram"), // ← implement in Phase 2
  facebook: notConnectedAdapter("facebook"), // ← implement in Phase 2
  x: notConnectedAdapter("x"), // ← implement in Phase 2
  linkedin: notConnectedAdapter("linkedin"), // ← implement in Phase 2
};

// ------------------------------------------------------------------
// 3. Insights engine — turns channel posts into knowledge
// ------------------------------------------------------------------

export interface ChannelInsights {
  postCount: number;
  /** heatmap[weekday 0=Sun][hour 0-23], normalised 0–100. */
  heatmap: AudienceHeatmap;
  /** Strongest weekday/hour cells, best first. */
  bestCells: { weekday: number; hour: number; score: number }[];
  /** Highest-engagement posts, best first. */
  topPosts: ChannelPost[];
  /** Average views across analysed posts. */
  averageViews: number;
  /** Plain-language patterns Beam noticed. */
  patterns: string[];
}

const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

/** Engagement = views weighted most, then shares/comments/likes. */
function engagement(post: ChannelPost): number {
  return post.views + post.shares * 20 + post.comments * 10 + post.likes * 2;
}

/** Weekday + hour of a moment in a timezone (for the heatmap). */
function weekdayHour(iso: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const weekdayName = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    weekdayName,
  );
  return { weekday: Math.max(0, weekday), hour };
}

/**
 * Analyse real channel posts into a best-time heatmap + patterns.
 * Pure function: same input → same output, easy to unit-test.
 * This already works — it is only waiting for real posts to read.
 */
export function analyzePosts(
  posts: ChannelPost[],
  timezone = "Africa/Lagos",
): ChannelInsights {
  // Accumulate engagement per weekday×hour cell.
  const totals: number[][] = Array.from({ length: 7 }, () =>
    Array.from({ length: 24 }, () => 0),
  );
  const counts: number[][] = Array.from({ length: 7 }, () =>
    Array.from({ length: 24 }, () => 0),
  );
  for (const post of posts) {
    const { weekday, hour } = weekdayHour(post.publishedAt, timezone);
    totals[weekday][hour] += engagement(post);
    counts[weekday][hour] += 1;
  }

  // Average per cell (one viral post shouldn't fake a pattern),
  // then normalise so the best cell = 100.
  let maxAverage = 0;
  const averages = totals.map((row, weekday) =>
    row.map((total, hour) => {
      const avg = counts[weekday][hour] ? total / counts[weekday][hour] : 0;
      if (avg > maxAverage) maxAverage = avg;
      return avg;
    }),
  );
  const heatmap = averages.map((row) =>
    row.map((avg) => (maxAverage ? Math.round((avg / maxAverage) * 100) : 0)),
  );

  const bestCells = heatmap
    .flatMap((row, weekday) =>
      row.map((score, hour) => ({ weekday, hour, score })),
    )
    .filter((cell) => cell.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const topPosts = [...posts]
    .sort((a, b) => engagement(b) - engagement(a))
    .slice(0, 5);

  const averageViews = posts.length
    ? Math.round(posts.reduce((sum, p) => sum + p.views, 0) / posts.length)
    : 0;

  const patterns: string[] = [];
  if (bestCells[0]) {
    const { weekday, hour } = bestCells[0];
    const hourLabel = `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
    patterns.push(
      `Your strongest slot is ${WEEKDAY_NAMES[weekday]} around ${hourLabel}.`,
    );
  }
  if (topPosts[0] && averageViews > 0) {
    const multiple = (topPosts[0].views / averageViews).toFixed(1);
    patterns.push(
      `"${topPosts[0].title}" outperformed your average by ${multiple}×.`,
    );
  }
  const questionTitles = posts.filter((p) => p.title.includes("?"));
  if (questionTitles.length >= 2 && posts.length >= 4) {
    const qAvg =
      questionTitles.reduce((s, p) => s + engagement(p), 0) /
      questionTitles.length;
    const allAvg =
      posts.reduce((s, p) => s + engagement(p), 0) / posts.length;
    if (qAvg > allAvg * 1.15) {
      patterns.push("Question-style titles earn you above-average engagement.");
    }
  }

  return {
    postCount: posts.length,
    heatmap,
    bestCells,
    topPosts,
    averageViews,
    patterns,
  };
}

// ------------------------------------------------------------------
// 4. The merge: real channel data if connected, else peaks
// ------------------------------------------------------------------

export interface BestTimeInsights {
  result: BestTimeResult;
  /** Null until a connected adapter returns real posts. */
  insights: ChannelInsights | null;
  /** Platforms that actually supplied data. */
  dataPlatforms: PlatformId[];
}

/**
 * The one function the UI calls. It checks connections, asks
 * each connected adapter for posts, and:
 *  - data found  → analyzePosts() heatmap blends into best-time,
 *                  source = "channel-analytics"
 *  - no data     → platform peaks + Postbeam history,
 *                  source = "platform-peaks"
 * When APIs connect, this starts returning real insights with
 * zero UI changes.
 */
export async function getBestTimeInsights(options: {
  platforms: PlatformId[];
  posts: ScheduledPost[];
  timezone?: string;
  now?: Date;
  /** Injectable for tests; defaults to saved connections. */
  connections?: Connections;
  /** Injectable for tests; defaults to the real registry. */
  adapters?: Record<PlatformId, AnalyticsAdapter>;
}): Promise<BestTimeInsights> {
  const timezone = options.timezone || "Africa/Lagos";
  const connections = options.connections ?? loadConnections();
  const adapters = options.adapters ?? ANALYTICS_ADAPTERS;

  const channelPosts: ChannelPost[] = [];
  const dataPlatforms: PlatformId[] = [];
  for (const platform of options.platforms) {
    if (!isConnected(connections, platform)) continue;
    try {
      const posts = await adapters[platform].fetchRecentPosts(50);
      if (posts && posts.length > 0) {
        channelPosts.push(...posts);
        dataPlatforms.push(platform);
      }
    } catch {
      // A platform API hiccup must never break scheduling —
      // fall back to peak times for that platform.
    }
  }

  const insights =
    channelPosts.length > 0 ? analyzePosts(channelPosts, timezone) : null;

  const result = recommendBestTimes({
    platforms: options.platforms,
    posts: options.posts,
    timezone,
    now: options.now,
    channelHeatmap: insights?.heatmap ?? null,
  });

  return { result, insights, dataPlatforms };
}

// ------------------------------------------------------------------
// 5. Per-post metric totals (Analytics page + metric rows)
// ------------------------------------------------------------------

export interface MetricTotals {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  reposts: number;
  saves: number;
  /** (likes+comments+shares+reposts) / views, as a percentage. */
  engagementRate: number;
}

/** Add up metrics across platforms/posts. Pure + unit-testable. */
export function summarizeMetrics(metrics: PostMetrics[]): MetricTotals {
  const totals = metrics.reduce(
    (sum, m) => ({
      views: sum.views + m.views,
      likes: sum.likes + m.likes,
      comments: sum.comments + m.comments,
      shares: sum.shares + m.shares,
      reposts: sum.reposts + (m.reposts ?? 0),
      saves: sum.saves + (m.saves ?? 0),
    }),
    { views: 0, likes: 0, comments: 0, shares: 0, reposts: 0, saves: 0 },
  );
  const engaged = totals.likes + totals.comments + totals.shares + totals.reposts;
  return {
    ...totals,
    engagementRate: totals.views
      ? Math.round((engaged / totals.views) * 1000) / 10
      : 0,
  };
}

/** All metric entries attached to a Postbeam post. */
export function postMetricList(post: ScheduledPost): PostMetrics[] {
  return post.metrics ? Object.values(post.metrics) : [];
}

/** Compact number for metric rows: 12400 → "12.4K". */
export function formatMetric(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

// ------------------------------------------------------------------
// 6. Sample dataset — for tests/dev preview ONLY.
//    Never shown to users as if it were their real analytics.
// ------------------------------------------------------------------

export function sampleChannelPosts(): ChannelPost[] {
  const make = (
    id: string,
    title: string,
    publishedAt: string,
    views: number,
  ): ChannelPost => ({
    platform: "youtube",
    id,
    title,
    publishedAt,
    views,
    likes: Math.round(views * 0.04),
    comments: Math.round(views * 0.004),
    shares: Math.round(views * 0.002),
    reposts: Math.round(views * 0.001),
  });
  // Lagos is UTC+1, so 11:00Z = 12:00 Lagos, 18:00Z = 19:00 Lagos.
  return [
    make("s1", "He Found $10 Million. Caught Over $10 of Gas.", "2026-12-14T11:00:00Z", 8200),
    make("s2", "She Invented Monopoly. She Got $500.", "2026-12-15T11:00:00Z", 9100),
    make("s3", "What Happens If You Fall Into a Black Hole?", "2026-12-16T11:00:00Z", 12400),
    make("s4", "Job Nobody Wants in Japan", "2026-12-16T18:00:00Z", 3100),
    make("s5", "Why Sailors Carried Storm Oil", "2026-12-17T11:00:00Z", 7800),
    make("s6", "The Rise and Fall of the Roman Empire", "2026-12-18T18:00:00Z", 2600),
    make("s7", "Your Brain's Secret Idea Zone", "2026-12-19T11:00:00Z", 8600),
  ];
}
