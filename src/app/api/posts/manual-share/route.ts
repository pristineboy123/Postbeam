import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { backfillConnectionsFromCookies, requireMember } from "@/lib/server/memberSession";
import {
  createScheduledPost,
  loadPlatformConnection,
  toClientPost,
} from "@/lib/server/scheduled";
import type { MetaConnection } from "@/lib/server/meta";
import { MANUAL_SHARE_EXPIRY_DAYS, manualPendingResult } from "@/lib/facebookDestination";
import { planHasPlatform, type PlanId } from "@/lib/features";
import type { PlatformId, PublishResult } from "@/lib/types";
import { ownsStoredPath } from "@/lib/storagePath";

/**
 * Post-now Facebook profile manual share: store the video privately and
 * create a ready-to-share package. Facebook result is manual/pending —
 * never posted — until the member marks it shared.
 */
export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in with Google first." }, { status: 401 });
  if (auth.member?.blocked) return NextResponse.json({ error: "Your Postbeam account is suspended." }, { status: 403 });
  const plan = (auth.member?.plan ?? "free") as PlanId;
  if (!planHasPlatform(plan, "facebook")) {
    return NextResponse.json({ error: "Facebook is not on your plan — upgrade or untick it.", code: "upgrade_required" }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    title?: string; caption?: string; firstComment?: string;
    platforms?: PlatformId[]; videoPathname?: string; videoName?: string;
    videoSize?: number; videoType?: string;
    publishResults?: Record<string, PublishResult>;
  };
  const title = body.title?.trim() ?? "";
  if (!title) return NextResponse.json({ error: "Give your post a title first." }, { status: 400 });
  if (!body.videoPathname || !body.videoSize) {
    return NextResponse.json({ error: "Pick a video file first." }, { status: 400 });
  }
  if (!ownsStoredPath(body.videoPathname, auth.memberId)) {
    return NextResponse.json({ error: "That video upload does not belong to your account." }, { status: 403 });
  }
  await backfillConnectionsFromCookies(request, auth.memberId);
  const meta = await loadPlatformConnection<MetaConnection>(auth.memberId, "meta").catch(() => null);
  if (!meta || meta.platforms?.facebook === false) {
    return NextResponse.json({ error: "Connect Facebook in Accounts first.", code: "connection_missing" }, { status: 409 });
  }
  const platforms = (body.platforms ?? []).filter((p) =>
    ["youtube", "tiktok", "instagram", "facebook", "linkedin"].includes(p),
  );
  if (!platforms.includes("facebook")) platforms.push("facebook");
  // Only keep other-platform results the client actually reported.
  const results: Record<string, PublishResult> = {};
  for (const [id, r] of Object.entries(body.publishResults ?? {})) {
    if (id !== "facebook" && platforms.includes(id as PlatformId) && r && typeof r.ok === "boolean") {
      results[id] = {
        ok: r.ok,
        url: typeof r.url === "string" ? r.url.slice(0, 500) : undefined,
        error: typeof r.error === "string" ? r.error.slice(0, 500) : undefined,
        note: typeof r.note === "string" ? r.note.slice(0, 500) : undefined,
        at: typeof r.at === "string" ? r.at : new Date().toISOString(),
      };
    }
  }
  results.facebook = manualPendingResult();
  const now = new Date();
  try {
    const row = await createScheduledPost({
      id: `srv_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      memberId: auth.memberId,
      title,
      caption: body.caption?.trim() ?? "",
      firstComment: body.firstComment?.trim() || null,
      platforms,
      scheduledAt: now.toISOString(),
      videoPathname: body.videoPathname,
      videoName: body.videoName ?? "video.mp4",
      videoSize: body.videoSize,
      videoType: body.videoType || "video/mp4",
      facebookDestination: "profile",
      status: "manual",
      results,
      manualExpiresAt: new Date(now.getTime() + MANUAL_SHARE_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    });
    return NextResponse.json({ post: toClientPost(row) });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not prepare the Facebook manual share." },
      { status: 502 },
    );
  }
}
