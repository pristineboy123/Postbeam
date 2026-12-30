import { NextRequest, NextResponse, after } from "next/server";
import {
  authenticatePartner, idempotentReplay, idempotentStore, processApiWebhooks,
} from "@/lib/server/partnerApi";
import { apiError, postStatusPayload, validCallbackUrl } from "@/lib/server/partnerHttp";
import {
  countScheduledInMonth, getScheduledPost, listConnectedPlatforms,
  loadPlatformConnection, publishDraftPost,
} from "@/lib/server/scheduled";
import { selectedMetaPage, type MetaConnection } from "@/lib/server/meta";
import { processDueScheduledPosts } from "@/lib/server/publishScheduled";
import { PLAN_LIMITS, planHasPlatform, type PlanId } from "@/lib/features";
import { parseTikTokOptions, validateTikTokOptions } from "@/lib/tiktokOptions";
import { parseYouTubeOptions, validateYouTubeOptions } from "@/lib/youtubeOptions";
import type { PlatformId } from "@/lib/types";

export const maxDuration = 300;
const PLATFORMS: PlatformId[] = ["youtube", "tiktok", "instagram", "facebook"];

/** Publish a draft now, or schedule it. Reuses the normal scheduler pipeline. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticatePartner(request, "posts:publish");
  if (!auth.ok) return apiError(auth.status, auth.code, auth.error);
  const { id } = await params;
  const idemKey = request.headers.get("idempotency-key");
  const replay = await idempotentReplay(auth.auth, `publish:${id}`, idemKey).catch(() => null);
  if (replay) return NextResponse.json(replay);

  const draft = await getScheduledPost(auth.auth.memberId, id).catch(() => null);
  if (!draft) return apiError(404, "draft_not_found", "That draft does not belong to this member.");
  if (draft.status !== "draft") {
    // Idempotent by state: publishing twice never duplicates platform posts.
    return NextResponse.json({ post: postStatusPayload(draft), alreadyPublished: true });
  }
  const body = (await request.json().catch(() => ({}))) as {
    platforms?: string[]; scheduledAt?: string; timezone?: string;
    facebookDestination?: "page" | "profile"; youtube?: unknown; tiktok?: unknown;
    callbackUrl?: string;
  };
  const platforms = (body.platforms?.length ? body.platforms : draft.platforms)
    .filter((p): p is PlatformId => PLATFORMS.includes(p as PlatformId));
  if (!platforms.length) return apiError(400, "platforms_required", "Pick at least one platform: youtube, tiktok, instagram, facebook.");
  const plan = auth.auth.member.plan as PlanId;
  const locked = platforms.find((p) => !planHasPlatform(plan, p));
  if (locked) {
    return apiError(403, "upgrade_required", `${locked} is not on this member's plan. Upgrade in Postbeam Billing or remove it.`, { platform: locked, plan });
  }
  const when = body.scheduledAt ? new Date(body.scheduledAt) : new Date();
  if (Number.isNaN(when.getTime())) {
    return apiError(400, "invalid_scheduled_at", "scheduledAt must be an ISO 8601 date-time with offset, e.g. 2026-12-31T08:00:00+01:00. Omit it to post now.");
  }
  if (body.timezone && !Intl.supportedValuesOf("timeZone").includes(body.timezone)) {
    return apiError(400, "invalid_timezone", "timezone must be an IANA name like Africa/Lagos. scheduledAt offset decides the instant.");
  }
  if (when.getTime() < Date.now() - 60_000) {
    return apiError(400, "scheduled_in_past", "That time is already past. Omit scheduledAt to post now.");
  }
  const youtubeOptions = parseYouTubeOptions(body.youtube) ?? draft.youtubeOptions;
  if (platforms.includes("youtube")) {
    const problem = validateYouTubeOptions(youtubeOptions);
    if (problem) return apiError(400, "invalid_youtube_options", problem);
  }
  const tiktokOptions = parseTikTokOptions(body.tiktok) ?? draft.tiktokOptions;
  if (platforms.includes("tiktok")) {
    const problem = validateTikTokOptions(tiktokOptions);
    if (problem) return apiError(400, "invalid_tiktok_options", problem);
  }
  const limit = PLAN_LIMITS[plan].scheduledPerMonth;
  if (Number.isFinite(limit)) {
    const used = await countScheduledInMonth(auth.auth.memberId, when).catch(() => 0);
    if (used >= limit) {
      return apiError(403, "plan_limit", `This plan allows ${limit} scheduled posts that month.`);
    }
  }
  const connected: string[] = await listConnectedPlatforms(auth.auth.memberId).catch(() => []);
  const missing = platforms.filter((p) =>
    p === "facebook" ? !connected.includes("meta") : !connected.includes(p));
  if (missing.length) {
    return apiError(409, "connection_missing",
      `Connect ${missing.join(", ")} in Postbeam Accounts first, then publish again.`,
      { missing, connectUrl: "https://www.postbeamhq.com/accounts" });
  }
  let facebookDestination: "page" | "profile" | null = null;
  if (platforms.includes("facebook")) {
    const meta = await loadPlatformConnection<MetaConnection>(auth.auth.memberId, "meta").catch(() => null);
    if (!meta || meta.platforms?.facebook === false) {
      return apiError(409, "connection_missing", "Connect Facebook in Postbeam Accounts first.", { missing: ["facebook"] });
    }
    if (body.facebookDestination === "profile" || meta.pages.length === 0) {
      facebookDestination = "profile";
    } else if (selectedMetaPage(meta)) {
      facebookDestination = "page";
    } else {
      return apiError(409, "facebook_choose_page",
        "Choose which Facebook Page to post to in Postbeam Accounts, or send facebookDestination: \"profile\" for manual share.");
    }
  }
  const callbackUrl = body.callbackUrl ? validCallbackUrl(body.callbackUrl) : null;
  if (body.callbackUrl && !callbackUrl) {
    return apiError(400, "invalid_callback_url", "callbackUrl must be an https URL.");
  }
  const row = await publishDraftPost({
    memberId: auth.auth.memberId, id, scheduledAt: when.toISOString(),
    platforms, facebookDestination, tiktokOptions, youtubeOptions, callbackUrl,
  }).catch(() => null);
  if (!row) return apiError(409, "draft_not_publishable", "Draft changed state. Check GET /api/v1/posts/{id}.");
  if (when.getTime() <= Date.now() + 60_000) {
    after(async () => {
      await processDueScheduledPosts(request, 2).catch(() => undefined);
      await processApiWebhooks().catch(() => 0);
    });
  }
  const payload = { post: postStatusPayload(row) };
  await idempotentStore(auth.auth, `publish:${id}`, idemKey, row.id, payload);
  return NextResponse.json(payload, { status: 202 });
}
