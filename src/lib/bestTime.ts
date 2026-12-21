/**
 * bestTime.ts — Beam's "Best time to post" brain.
 *
 * HOW IT WORKS TODAY (channels not connected yet):
 *   1. Platform peak windows — general research-based times when
 *      people scroll YouTube Shorts / TikTok / Instagram Reels /
 *      Facebook / X / LinkedIn (lunch and evenings win for video;
 *      X peaks weekday mornings, LinkedIn Tue–Thu business hours).
 *   2. Your own Postbeam history — if you usually post at 12:00,
 *      Beam rewards slots near 12:00, because a consistent time
 *      trains your audience to expect you.
 *   3. No clashing — slots within 2 hours of an already-scheduled
 *      post are pushed down, so your videos don't fight each other.
 *
 * Everything is computed in the timezone from your Profile
 * (default Africa/Lagos) and labelled with it.
 *
 * UPGRADE PATH: when channels connect (Phase 2 APIs), Beam can
 * read your real views/engagement per hour and learn YOUR
 * audience's best time. Only this file changes.
 */

import type { PlatformId, ScheduledPost } from "./types";

/** One recommended slot. */
export interface BestTimeSlot {
  /** Exact moment, ISO string (UTC inside, like all our dates). */
  at: string;
  /** Friendly label, e.g. "Tomorrow, Mon 21 Dec · 12:00 PM". */
  label: string;
  /** 0–100 score, higher = better expected attention. */
  score: number;
  /** Human reasons, e.g. "TikTok evening peak". */
  reasons: string[];
}

export interface BestTimeResult {
  /**
   * Where the recommendation came from:
   * - "platform-peaks": research peak times + Postbeam history
   *   (used until a channel is connected)
   * - "channel-analytics": the member's real channel data was
   *   blended in (see analytics.ts — activates automatically
   *   once a platform API is connected)
   */
  source: "platform-peaks" | "channel-analytics";
  timezone: string;
  /** e.g. "Lagos time" — shown next to every slot. */
  timezoneLabel: string;
  top: BestTimeSlot;
  alternatives: BestTimeSlot[];
  /** The hour you post most often, if history shows one. */
  usualHour: number | null;
}

// ------------------------------------------------------------------
// 1. Platform peak windows (local audience time)
//    score: how strong that window is, 0–10
// ------------------------------------------------------------------

interface PeakWindow {
  from: number; // hour, inclusive
  to: number; // hour, exclusive
  score: number;
  label: string;
  weekendOnly?: boolean;
  weekdayOnly?: boolean;
  /** Only these weekdays (0=Sun … 6=Sat), e.g. LinkedIn Tue–Thu. */
  weekdays?: number[];
}

const PEAKS: Record<PlatformId, PeakWindow[]> = {
  youtube: [
    { from: 12, to: 15, score: 8, label: "YouTube Shorts lunch peak" },
    { from: 18, to: 21, score: 10, label: "YouTube evening peak" },
    { from: 10, to: 13, score: 9, label: "YouTube weekend morning peak", weekendOnly: true },
    { from: 7, to: 9, score: 5, label: "YouTube morning scroll", weekdayOnly: true },
  ],
  tiktok: [
    { from: 11, to: 13, score: 8, label: "TikTok lunch peak" },
    { from: 18, to: 22, score: 10, label: "TikTok evening peak" },
    { from: 10, to: 12, score: 8, label: "TikTok weekend late-morning peak", weekendOnly: true },
    { from: 7, to: 9, score: 6, label: "TikTok morning scroll", weekdayOnly: true },
  ],
  instagram: [
    { from: 11, to: 13, score: 9, label: "Instagram Reels lunch peak" },
    { from: 18, to: 21, score: 10, label: "Instagram evening peak" },
    { from: 10, to: 12, score: 8, label: "Instagram weekend morning peak", weekendOnly: true },
  ],
  facebook: [
    { from: 9, to: 12, score: 9, label: "Facebook morning peak", weekdayOnly: true },
    { from: 13, to: 15, score: 8, label: "Facebook afternoon peak" },
    { from: 19, to: 21, score: 7, label: "Facebook evening scroll" },
    { from: 10, to: 13, score: 8, label: "Facebook weekend peak", weekendOnly: true },
  ],
  // X: people check the timeline before work and at lunch.
  x: [
    { from: 8, to: 10, score: 10, label: "X weekday morning peak", weekdayOnly: true },
    { from: 12, to: 13, score: 8, label: "X lunch peak", weekdayOnly: true },
    { from: 17, to: 19, score: 7, label: "X after-work scroll", weekdayOnly: true },
    { from: 10, to: 12, score: 6, label: "X weekend late-morning", weekendOnly: true },
  ],
  // LinkedIn: professionals scroll Tue–Thu during business hours.
  linkedin: [
    { from: 8, to: 10, score: 10, label: "LinkedIn Tue–Thu morning peak", weekdays: [2, 3, 4] },
    { from: 12, to: 13, score: 8, label: "LinkedIn lunch peak", weekdays: [2, 3, 4] },
    { from: 17, to: 18, score: 7, label: "LinkedIn end-of-workday peak", weekdays: [2, 3, 4] },
    { from: 9, to: 11, score: 6, label: "LinkedIn weekday morning", weekdayOnly: true },
  ],
};

/** Candidate hours Beam considers (on the hour, audience time). */
const CANDIDATE_HOURS = [7, 8, 9, 10, 11, 12, 13, 15, 17, 18, 19, 20, 21];

// ------------------------------------------------------------------
// 2. Timezone helpers (no library needed — Intl does the work)
// ------------------------------------------------------------------

/** "Africa/Lagos" → "Lagos time". */
export function timezoneLabel(tz: string): string {
  const city = tz.split("/").pop()?.replace(/_/g, " ") ?? tz;
  return `${city} time`;
}

/** The wall-clock parts (year/month/day/hour/weekday) of a moment in `tz`. */
function partsInTz(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekdayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
    weekday: weekdayMap[get("weekday")] ?? 0,
  };
}

/**
 * Convert a wall-clock time in `tz` ("21 Dec, 12:00 in Lagos")
 * into the real UTC moment. Trick: guess UTC, see what wall time
 * that guess shows in the zone, then shift by the difference.
 */
function zonedTimeToUtc(
  year: number, month: number, day: number, hour: number, tz: string,
): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, 0, 0));
  const shown = partsInTz(guess, tz);
  const shownAsUtc = Date.UTC(
    shown.year, shown.month - 1, shown.day, shown.hour, shown.minute,
  );
  return new Date(guess.getTime() + (guess.getTime() - shownAsUtc));
}

/** "Tomorrow, Mon 21 Dec · 12:00 PM" in the given timezone. */
function slotLabel(date: Date, tz: string, now: Date): string {
  const dayFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, weekday: "short", day: "numeric", month: "short",
  });
  const timeFmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true,
  });
  const today = partsInTz(now, tz);
  const slot = partsInTz(date, tz);
  const dayDiff =
    (Date.UTC(slot.year, slot.month - 1, slot.day) -
      Date.UTC(today.year, today.month - 1, today.day)) / 86_400_000;
  const prefix = dayDiff === 0 ? "Today" : dayDiff === 1 ? "Tomorrow" : null;
  const day = dayFmt.format(date);
  return `${prefix ? `${prefix}, ` : ""}${day} · ${timeFmt.format(date)}`;
}

// ------------------------------------------------------------------
// 3. The scoring engine
// ------------------------------------------------------------------

export function recommendBestTimes(options: {
  platforms: PlatformId[];
  /** Your Postbeam posts (history + already scheduled). */
  posts: ScheduledPost[];
  timezone?: string;
  /** Injectable "now" so this can be unit-tested. */
  now?: Date;
  /**
   * Optional real channel performance: heatmap[weekday][hour]
   * scored 0–100, from analytics.ts analyzePosts(). When present,
   * it is blended into every slot and `source` flips to
   * "channel-analytics" automatically.
   */
  channelHeatmap?: number[][] | null;
}): BestTimeResult {
  const tz = options.timezone || "Africa/Lagos";
  const now = options.now ?? new Date();
  const platforms = options.platforms.length
    ? options.platforms
    : (["youtube"] as PlatformId[]);

  // Your usual posting hour, from posted + scheduled history.
  const hourCounts = new Map<number, number>();
  for (const post of options.posts) {
    if (!post.scheduledAt || post.status === "draft") continue;
    const h = partsInTz(new Date(post.scheduledAt), tz).hour;
    hourCounts.set(h, (hourCounts.get(h) ?? 0) + 1);
  }
  let usualHour: number | null = null;
  let usualCount = 0;
  for (const [hour, count] of hourCounts) {
    if (count > usualCount) {
      usualHour = hour;
      usualCount = count;
    }
  }
  // One post is not a habit yet — need at least 2 at the same hour.
  if (usualCount < 2) usualHour = null;

  const scheduledMoments = options.posts
    .filter((p) => p.status === "scheduled" && p.scheduledAt)
    .map((p) => new Date(p.scheduledAt as string).getTime());

  const today = partsInTz(now, tz);
  const scored: BestTimeSlot[] = [];

  // Look at the next 7 days, candidate hour by candidate hour.
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    // A noon-UTC anchor safely identifies the calendar day in `tz`.
    const anchor = zonedTimeToUtc(
      today.year, today.month, today.day + dayOffset, 12, tz,
    );
    const dayParts = partsInTz(anchor, tz);
    const isWeekend = dayParts.weekday === 0 || dayParts.weekday === 6;

    for (const hour of CANDIDATE_HOURS) {
      const at = zonedTimeToUtc(
        dayParts.year, dayParts.month, dayParts.day, hour, tz,
      );
      // Only future slots, at least 30 minutes from now.
      if (at.getTime() < now.getTime() + 30 * 60_000) continue;

      const reasons: string[] = [];
      let score = 0;

      // Platform peaks: average the best window per platform.
      let peakTotal = 0;
      const peakLabels: string[] = [];
      for (const platform of platforms) {
        let bestForPlatform = 2; // baseline: people are awake
        let bestLabel: string | null = null;
        for (const peak of PEAKS[platform]) {
          if (peak.weekendOnly && !isWeekend) continue;
          if (peak.weekdayOnly && isWeekend) continue;
          if (peak.weekdays && !peak.weekdays.includes(dayParts.weekday)) continue;
          if (hour >= peak.from && hour < peak.to && peak.score > bestForPlatform) {
            bestForPlatform = peak.score;
            bestLabel = peak.label;
          }
        }
        peakTotal += bestForPlatform;
        if (bestLabel && bestForPlatform >= 8) peakLabels.push(bestLabel);
      }
      score += (peakTotal / platforms.length) * 6; // up to 60 points
      reasons.push(...[...new Set(peakLabels)].slice(0, 2));

      // Weekday strength: Tue–Thu audiences are most active.
      const dayBonus = [6, 4, 8, 8, 8, 5, 6][dayParts.weekday];
      score += dayBonus;

      // Consistency with your usual posting hour.
      if (usualHour !== null) {
        const distance = Math.abs(hour - usualHour);
        if (distance === 0) {
          score += 14;
          reasons.push(
            `Your usual posting time (${usualHour % 12 || 12} ${usualHour < 12 ? "AM" : "PM"}) — consistency trains your audience`,
          );
        } else if (distance === 1) {
          score += 7;
          reasons.push("Close to your usual posting time");
        }
      }

      if (dayBonus >= 8) reasons.push("Midweek audiences are most active");

      // Real channel data, when a platform is connected.
      const channelScore =
        options.channelHeatmap?.[dayParts.weekday]?.[hour] ?? null;
      if (channelScore !== null) {
        score += channelScore * 0.35; // up to +35: your data leads
        if (channelScore >= 70) {
          reasons.unshift("Your channel performs best around this time");
        }
      }

      // Clashes with already-scheduled posts.
      const clash = scheduledMoments.some(
        (t) => Math.abs(t - at.getTime()) < 2 * 3_600_000,
      );
      const sameDayPost = scheduledMoments.some((t) => {
        const p = partsInTz(new Date(t), tz);
        return (
          p.year === dayParts.year && p.month === dayParts.month &&
          p.day === dayParts.day
        );
      });
      if (clash) {
        score -= 35;
      } else {
        reasons.push("No clash with your scheduled posts");
        if (sameDayPost) score -= 6; // second post that day: slight cost
      }

      // Sooner is slightly better than perfect-but-next-week.
      score -= dayOffset * 1.5;

      scored.push({
        at: at.toISOString(),
        label: slotLabel(at, tz, now),
        score: Math.max(0, Math.min(100, Math.round(score))),
        reasons: reasons.slice(0, 3),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];

  // Alternatives: strong slots at least 3 hours away from the top
  // pick and from each other, so they are real choices.
  const alternatives: BestTimeSlot[] = [];
  for (const slot of scored.slice(1)) {
    const farEnough = [top, ...alternatives].every(
      (chosen) =>
        Math.abs(new Date(chosen.at).getTime() - new Date(slot.at).getTime()) >=
        3 * 3_600_000,
    );
    if (farEnough) alternatives.push(slot);
    if (alternatives.length === 3) break;
  }

  return {
    source: options.channelHeatmap ? "channel-analytics" : "platform-peaks",
    timezone: tz,
    timezoneLabel: timezoneLabel(tz),
    top,
    alternatives,
    usualHour,
  };
}
