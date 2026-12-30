import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import {
  authenticatePartner, createApiUpload, idempotentReplay, idempotentStore,
} from "@/lib/server/partnerApi";
import { apiError } from "@/lib/server/partnerHttp";
import {
  createR2MultipartUpload, getR2Config, presignR2PartUrls, presignR2Url,
} from "@/lib/server/storage";
import { MULTIPART_PART_BYTES, MULTIPART_THRESHOLD_BYTES, planUploadParts } from "@/lib/storagePath";

export const maxDuration = 60;

const VIDEO_TYPES = /^video\/(mp4|quicktime|webm|x-m4v|mpeg)$/;

/** Create a direct-to-R2 upload session for one edited video. */
export async function POST(request: NextRequest) {
  const auth = await authenticatePartner(request, "uploads:write");
  if (!auth.ok) return apiError(auth.status, auth.code, auth.error);
  const idemKey = request.headers.get("idempotency-key");
  const replay = await idempotentReplay(auth.auth, "uploads", idemKey).catch(() => null);
  if (replay) return NextResponse.json(replay);

  const body = (await request.json().catch(() => ({}))) as {
    filename?: string; contentType?: string; sizeBytes?: number; durationSeconds?: number;
  };
  const filename = (body.filename ?? "video.mp4").replace(/[^\w.\- ]/g, "").slice(0, 120) || "video.mp4";
  const contentType = body.contentType ?? "video/mp4";
  const size = Number(body.sizeBytes ?? 0);
  const duration = body.durationSeconds != null ? Number(body.durationSeconds) : null;
  const isThumbnail = /^image\/(jpeg|png|webp)$/.test(contentType);
  if (!VIDEO_TYPES.test(contentType) && !isThumbnail) {
    return apiError(400, "invalid_file_type", "contentType must be a video type (mp4, mov, webm, m4v, mpeg) or a thumbnail image (jpeg, png, webp).");
  }
  if (!Number.isFinite(size) || size <= 0 || size > (isThumbnail ? 2 * 1024 * 1024 : 2 * 1024 * 1024 * 1024)) {
    return apiError(400, "invalid_file_size", isThumbnail ? "Thumbnail must be under 2MB." : "sizeBytes must be between 1 and 2GB.");
  }
  if (duration != null && (!Number.isFinite(duration) || duration <= 0 || duration > 12 * 3600)) {
    return apiError(400, "invalid_duration", "durationSeconds must be a positive number under 12 hours.");
  }
  const config = getR2Config();
  if (!config) return apiError(503, "storage_unavailable", "Video storage is not configured. Try again later.");

  const ext = filename.includes(".") ? filename.slice(filename.lastIndexOf(".")) : ".mp4";
  const key = `scheduled/${auth.auth.memberId}/${isThumbnail ? "thumb-" : ""}api-${Date.now()}-${randomBytes(6).toString("hex")}${ext}`;
  try {
    let payload: Record<string, unknown>;
    if (size <= MULTIPART_THRESHOLD_BYTES) {
      const upload = await createApiUpload({
        auth: auth.auth, pathname: `r2:${key}`, filename, size, contentType,
        durationSeconds: duration, multipartId: null,
      });
      payload = {
        uploadId: upload.id, mode: "single", expiresAt: upload.expiresAt,
        putUrl: presignR2Url(config, "PUT", key, 3600),
        headers: { "content-type": contentType },
      };
    } else {
      const multipartId = await createR2MultipartUpload(config, key, contentType);
      const upload = await createApiUpload({
        auth: auth.auth, pathname: `r2:${key}`, filename, size, contentType,
        durationSeconds: duration, multipartId,
      });
      const parts = planUploadParts(size);
      payload = {
        uploadId: upload.id, mode: "multipart", expiresAt: upload.expiresAt,
        partSizeBytes: MULTIPART_PART_BYTES,
        parts: parts.map((p, i) => ({
          partNumber: p.partNumber, offset: p.offset, sizeBytes: p.size,
          putUrl: presignR2PartUrls(config, key, multipartId, parts.length)[i],
        })),
      };
    }
    await idempotentStore(auth.auth, "uploads", idemKey, String(payload.uploadId), payload);
    return NextResponse.json(payload, { status: 201 });
  } catch (e) {
    return apiError(502, "storage_error", e instanceof Error ? e.message : "Upload could not start.");
  }
}
