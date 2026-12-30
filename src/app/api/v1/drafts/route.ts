import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import {
  authenticatePartner, getApiUpload, idempotentReplay, idempotentStore, markApiUpload,
} from "@/lib/server/partnerApi";
import { apiError, postStatusPayload, validCallbackUrl } from "@/lib/server/partnerHttp";
import { createScheduledPost } from "@/lib/server/scheduled";
import { parseTikTokOptions } from "@/lib/tiktokOptions";
import { parseYouTubeOptions } from "@/lib/youtubeOptions";
import type { PlatformId } from "@/lib/types";

export const maxDuration = 60;
const PLATFORMS: PlatformId[] = ["youtube", "tiktok", "instagram", "facebook"];

/** Create a draft post from a completed upload. Nothing publishes yet. */
export async function POST(request: NextRequest) {
  const auth = await authenticatePartner(request, "drafts:write");
  if (!auth.ok) return apiError(auth.status, auth.code, auth.error);
  const idemKey = request.headers.get("idempotency-key");
  const replay = await idempotentReplay(auth.auth, "drafts", idemKey).catch(() => null);
  if (replay) return NextResponse.json(replay);

  const body = (await request.json().catch(() => ({}))) as {
    uploadId?: string; thumbnailUploadId?: string; title?: string; caption?: string;
    hashtags?: string[]; firstComment?: string; platforms?: string[];
    youtube?: unknown; tiktok?: unknown; callbackUrl?: string;
  };
  const title = body.title?.trim() ?? "";
  if (!title) return apiError(400, "title_required", "Give the draft a title.");
  if (!body.uploadId) return apiError(400, "upload_required", "Send uploadId from a completed upload.");
  const upload = await getApiUpload(auth.auth, body.uploadId).catch(() => null);
  if (!upload) return apiError(404, "upload_not_found", "That upload does not belong to this member.");
  if (upload.status !== "completed") {
    return apiError(409, "upload_incomplete", "Complete the upload first (POST /api/v1/uploads/complete).");
  }
  let thumbnail = null;
  if (body.thumbnailUploadId) {
    thumbnail = await getApiUpload(auth.auth, body.thumbnailUploadId).catch(() => null);
    if (!thumbnail || thumbnail.status !== "completed" || !thumbnail.contentType.startsWith("image/")) {
      return apiError(400, "invalid_thumbnail", "thumbnailUploadId must be a completed image upload.");
    }
  }
  const platforms = (body.platforms ?? []).filter((p): p is PlatformId =>
    PLATFORMS.includes(p as PlatformId));
  const hashtags = (body.hashtags ?? [])
    .map((h) => `#${String(h).replace(/^#+/, "").replace(/\s+/g, "")}`)
    .filter((h) => h.length > 1).slice(0, 30);
  const caption = [body.caption?.trim() ?? "", hashtags.join(" ")].filter(Boolean).join("\n\n");
  const callbackUrl = body.callbackUrl ? validCallbackUrl(body.callbackUrl) : null;
  if (body.callbackUrl && !callbackUrl) {
    return apiError(400, "invalid_callback_url", "callbackUrl must be an https URL.");
  }
  try {
    const row = await createScheduledPost({
      id: `api_${Date.now()}_${randomBytes(6).toString("hex")}`,
      memberId: auth.auth.memberId,
      title: title.slice(0, 200),
      caption: caption.slice(0, 5000),
      firstComment: body.firstComment?.trim().slice(0, 1000) || null,
      platforms,
      scheduledAt: new Date().toISOString(),
      videoPathname: upload.pathname,
      videoName: upload.filename,
      videoSize: upload.size,
      videoType: upload.contentType,
      thumbnailPathname: thumbnail?.pathname ?? null,
      thumbnailName: thumbnail?.filename ?? null,
      thumbnailSize: thumbnail?.size ?? null,
      thumbnailType: thumbnail?.contentType ?? null,
      tiktokOptions: parseTikTokOptions(body.tiktok),
      youtubeOptions: parseYouTubeOptions(body.youtube),
      status: "draft",
      apiPartnerId: auth.auth.partner.id,
      apiCallbackUrl: callbackUrl,
    });
    await markApiUpload(auth.auth, upload.id, "attached");
    if (thumbnail) await markApiUpload(auth.auth, thumbnail.id, "attached");
    const payload = { draft: postStatusPayload(row) };
    await idempotentStore(auth.auth, "drafts", idemKey, row.id, payload);
    return NextResponse.json(payload, { status: 201 });
  } catch (e) {
    return apiError(502, "draft_failed", e instanceof Error ? e.message : "Draft could not be created.");
  }
}
