import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { backfillConnectionsFromCookies, requireMember } from "@/lib/server/memberSession";
import {
  countScheduledInMonth,
  createScheduledPost,
  listConnectedPlatforms,
  listScheduledPosts,
  loadPlatformConnection,
  toClientPost,
} from "@/lib/server/scheduled";
import { selectedMetaPage, type MetaConnection } from "@/lib/server/meta";
import { processDueScheduledPosts } from "@/lib/server/publishScheduled";
import { PLAN_LIMITS, planHasFeature, planHasPlatform, type PlanId } from "@/lib/features";
import type { PlatformId } from "@/lib/types";
import { parseTikTokOptions, validateTikTokOptions } from "@/lib/tiktokOptions";
import { parseYouTubeOptions, validateYouTubeOptions } from "@/lib/youtubeOptions";
import { isThumbnailStoredPath, ownsStoredPath } from "@/lib/storagePath";

export const maxDuration = 300;

const SCHEDULABLE: PlatformId[] = ["youtube", "tiktok", "instagram", "facebook"];

export async function GET(request: NextRequest) {
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ posts: [], signedIn: false });
  // Opportunistic trigger: if anything is due, publish it in the background
  // even between external cron pings.
  after(async () => {
    await processDueScheduledPosts(request, 2).catch(() => undefined);
  });
  const posts = await listScheduledPosts(auth.memberId).catch(() => []);
  return NextResponse.json({ posts: posts.map(toClientPost), signedIn: true });
}

export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) {
    return NextResponse.json(
      { error: "Sign in with Google first, then schedule your post." },
      { status: 401 },
    );
  }
  if (auth.member?.blocked) {
    return NextResponse.json({ error: "Your Postbeam account is suspended." }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    title?: string; caption?: string; firstComment?: string;
    platforms?: PlatformId[]; scheduledAt?: string;
    videoPathname?: string; videoName?: string; videoSize?: number; videoType?: string;
    thumbnailPathname?: string | null; thumbnailName?: string | null;
    thumbnailSize?: number | null; thumbnailType?: string | null;
    tiktokOptions?: unknown;
    youtubeOptions?: unknown;
    facebookDestination?: "page" | "profile";
    source?: string;
  };
  const title = body.title?.trim() ?? "";
  const platforms = (body.platforms ?? []).filter((p) =>
    ["youtube", "tiktok", "instagram", "facebook"].includes(p),
  );
  const when = body.scheduledAt ? new Date(body.scheduledAt) : null;
  if (!title) return NextResponse.json({ error: "Give your post a title first." }, { status: 400 });
  if (platforms.length === 0) return NextResponse.json({ error: "Pick at least one platform." }, { status: 400 });
  if (!when || Number.isNaN(when.getTime())) {
    return NextResponse.json({ error: "Pick a date and time to schedule for." }, { status: 400 });
  }
  if (when.getTime() < Date.now() - 60_000) {
    return NextResponse.json(
      { error: "That time is already past — pick a future time, or use Post now." },
      { status: 400 },
    );
  }
  if (!body.videoPathname || !body.videoSize) {
    return NextResponse.json(
      { error: "Pick a video file first — scheduled posts upload the video to Postbeam storage so it can post while you are offline." },
      { status: 400 },
    );
  }
  if (
    body.thumbnailPathname &&
    (!isThumbnailStoredPath(body.thumbnailPathname, auth.memberId) ||
      !body.thumbnailSize ||
      body.thumbnailSize > 2 * 1024 * 1024 ||
      !/^image\/(jpeg|png|webp)$/.test(body.thumbnailType ?? ""))
  ) {
    return NextResponse.json(
      { error: "That thumbnail must be a JPG, PNG or WebP under 2MB." },
      { status: 400 },
    );
  }
  if (!ownsStoredPath(body.videoPathname, auth.memberId)) {
    return NextResponse.json({ error: "That video upload does not belong to your account." }, { status: 403 });
  }
  const plan = (auth.member?.plan ?? "free") as PlanId;
  if (body.source === "bulk" && !planHasFeature(plan, "bulkUpload")) {
    return NextResponse.json(
      { error: "Bulk upload is a Pro feature — upgrade to use it.", code: "upgrade_required" },
      { status: 403 },
    );
  }
  if (body.firstComment?.trim() && !planHasFeature(plan, "firstComment")) {
    return NextResponse.json(
      { error: "First comment is a Pro feature — upgrade to use it.", code: "upgrade_required" },
      { status: 403 },
    );
  }
  const locked = platforms.find((p) => !planHasPlatform(plan, p));
  if (locked) {
    return NextResponse.json(
      { error: `${locked} is not on your plan — upgrade or untick it.`, code: "upgrade_required" },
      { status: 403 },
    );
  }
  const youtubeOptions = parseYouTubeOptions(body.youtubeOptions);
  if (platforms.includes("youtube")) {
    const ytProblem = validateYouTubeOptions(youtubeOptions);
    if (ytProblem) return NextResponse.json({ error: ytProblem }, { status: 400 });
  }
  const tiktokOptions = parseTikTokOptions(body.tiktokOptions);
  if (platforms.includes("tiktok")) {
    const optionsProblem = validateTikTokOptions(tiktokOptions);
    if (optionsProblem) return NextResponse.json({ error: optionsProblem }, { status: 400 });
  }
  const limit = PLAN_LIMITS[plan].scheduledPerMonth;
  if (Number.isFinite(limit)) {
    const used = await countScheduledInMonth(auth.memberId, when).catch(() => 0);
    if (used >= limit) {
      return NextResponse.json(
        { error: `Your plan allows ${limit} scheduled posts that month. Upgrade for more.` },
        { status: 403 },
      );
    }
  }
  // Make sure the scheduler holds encrypted tokens for the chosen platforms.
  await backfillConnectionsFromCookies(request, auth.memberId);
  const connected: string[] = await listConnectedPlatforms(auth.memberId).catch(() => []);
  const needed = platforms.filter((p) => SCHEDULABLE.includes(p));
  const missing = needed.filter((p) =>
    p === "facebook" ? !connected.includes("meta") : !connected.includes(p),
  );
  if (missing.length > 0) {
    const names = missing.map((p) => (p === "youtube" ? "YouTube" : p === "tiktok" ? "TikTok" : p === "instagram" ? "Instagram" : "Facebook"));
    return NextResponse.json(
      {
        error: `Connect ${names.join(" and ")} in Accounts first — scheduled posting needs the connection saved on Postbeam's server.`,
        code: "connection_missing",
        missing,
      },
      { status: 409 },
    );
  }
  // Facebook destination is decided server-side from the real connection:
  // selected/single Page = automatic; no Page (or explicit profile
  // choice) = manual share; several Pages unchosen needs a choice.
  let facebookDestination: "page" | "profile" | null = null;
  if (platforms.includes("facebook")) {
    const meta = await loadPlatformConnection<MetaConnection>(auth.memberId, "meta").catch(() => null);
    if (!meta || meta.platforms?.facebook === false) {
      return NextResponse.json({ error: "Connect Facebook in Accounts first.", code: "connection_missing", missing: ["facebook"] }, { status: 409 });
    }
    if (body.facebookDestination === "profile" || meta.pages.length === 0) {
      facebookDestination = "profile";
    } else if (selectedMetaPage(meta)) {
      facebookDestination = "page";
    } else {
      return NextResponse.json(
        { error: "Choose which Facebook Page to post to in Accounts, or use profile manual share.", code: "facebook_choose_page" },
        { status: 409 },
      );
    }
  }
  const id = `srv_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  try {
    const row = await createScheduledPost({
      id,
      memberId: auth.memberId,
      title,
      caption: body.caption?.trim() ?? "",
      firstComment: body.firstComment?.trim() || null,
      platforms: needed,
      scheduledAt: when.toISOString(),
      videoPathname: body.videoPathname,
      videoName: body.videoName ?? "video.mp4",
      videoSize: body.videoSize,
      videoType: body.videoType || "video/mp4",
      thumbnailPathname: body.thumbnailPathname ?? null,
      thumbnailName: body.thumbnailName ?? null,
      thumbnailSize: body.thumbnailSize ?? null,
      thumbnailType: body.thumbnailType ?? null,
      tiktokOptions: platforms.includes("tiktok") ? tiktokOptions : null,
      youtubeOptions: platforms.includes("youtube") ? youtubeOptions : null,
      facebookDestination,
    });
    return NextResponse.json({ post: toClientPost(row) });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not schedule that post." },
      { status: 502 },
    );
  }
}
