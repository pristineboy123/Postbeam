
import type { PlatformId, PostMetrics, ScheduledPost } from "./types";
import { loadConnections, isConnected, type Connections } from "./connections";
import { recommendBestTimes, type BestTimeResult } from "./bestTime";

export interface ChannelPost {
  platform: PlatformId;
  id: string;
  title: string;
  publishedAt: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  reposts?: number;
  saves?: number;
}

export interface AccountStats {
  platform: PlatformId;
  handle: string;
  followers: number;
  totalViews: number;
  postCount: number;
}

export type AudienceHeatmap = number[][];

export interface AnalyticsAdapter {
  platform: PlatformId;
  fetchAccountStats(): Promise<AccountStats | null>;
  fetchRecentPosts(limit?: number): Promise<ChannelPost[] | null>;
  fetchAudienceActiveHours(): Promise<AudienceHeatmap | null>;
}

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
    return null;
  },
};

export const ANALYTICS_ADAPTERS: Record<PlatformId, AnalyticsAdapter> = {
  youtube: youtubeAdapter,
  tiktok: notConnectedAdapter("tiktok"), 
  instagram: notConnectedAdapter("instagram"), 
  facebook: notConnectedAdapter("facebook"), 
  x: notConnectedAdapter("x"), 
  linkedin: notConnectedAdapter("linkedin"), 
};

export interface ChannelInsights {
  postCount: number;
  heatmap: AudienceHeatmap;
  bestCells: { weekday: number; hour: number; score: number }[];
  topPosts: ChannelPost[];
  averageViews: number;
  patterns: string[];
}

const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

function engagement(post: ChannelPost): number {
  return post.views + post.shares * 20 + post.comments * 10 + post.likes * 2;
}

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

export function analyzePosts(
  posts: ChannelPost[],
  timezone = "Africa/Lagos",
): ChannelInsights {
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

export interface BestTimeInsights {
  result: BestTimeResult;
  insights: ChannelInsights | null;
  dataPlatforms: PlatformId[];
}

export async function getBestTimeInsights(options: {
  platforms: PlatformId[];
  posts: ScheduledPost[];
  timezone?: string;
  now?: Date;
  connections?: Connections;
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

export interface MetricTotals {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  reposts: number;
  saves: number;
  engagementRate: number;
}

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

export function postMetricList(post: ScheduledPost): PostMetrics[] {
  return post.metrics ? Object.values(post.metrics) : [];
}

export function formatMetric(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

