import { NextRequest, NextResponse } from "next/server";
import { authenticatePartner, getApiUpload, markApiUpload } from "@/lib/server/partnerApi";
import { apiError } from "@/lib/server/partnerHttp";
import { completeR2MultipartUpload, getR2Config, storedObjectSize } from "@/lib/server/storage";
import { parseStoredPath } from "@/lib/storagePath";

export const maxDuration = 120;

/** Finish an upload: completes multipart (if any) and verifies the object landed. */
export async function POST(request: NextRequest) {
  const auth = await authenticatePartner(request, "uploads:write");
  if (!auth.ok) return apiError(auth.status, auth.code, auth.error);
  const body = (await request.json().catch(() => ({}))) as {
    uploadId?: string; parts?: Array<{ partNumber?: number; etag?: string }>;
  };
  if (!body.uploadId) return apiError(400, "invalid_request", "Send {uploadId, parts?}.");
  const upload = await getApiUpload(auth.auth, body.uploadId).catch(() => null);
  if (!upload) return apiError(404, "upload_not_found", "That upload does not belong to this member.");
  if (upload.status === "completed" || upload.status === "attached") {
    return NextResponse.json({ uploadId: upload.id, status: upload.status, sizeBytes: upload.size });
  }
  const config = getR2Config();
  if (!config) return apiError(503, "storage_unavailable", "Video storage is not configured.");
  try {
    if (upload.multipartId) {
      const parts = (body.parts ?? [])
        .filter((p) => Number.isInteger(p.partNumber) && typeof p.etag === "string" && p.etag)
        .map((p) => ({ partNumber: p.partNumber as number, etag: p.etag as string }));
      if (!parts.length) return apiError(400, "parts_missing", "Multipart upload needs parts: [{partNumber, etag}].");
      await completeR2MultipartUpload(config, parseStoredPath(upload.pathname).key, upload.multipartId, parts);
    }
    // Verify the object really landed with the declared size.
    const storedSize = await storedObjectSize(upload.pathname);
    if (storedSize == null) return apiError(409, "upload_incomplete", "Video has not landed in storage yet. Finish the PUT(s), then complete again.");
    if (storedSize !== upload.size) {
      return apiError(409, "size_mismatch", `Stored size ${storedSize} does not match declared ${upload.size}. Re-upload the video.`);
    }
    await markApiUpload(auth.auth, upload.id, "completed");
    return NextResponse.json({ uploadId: upload.id, status: "completed", sizeBytes: upload.size });
  } catch (e) {
    return apiError(502, "storage_error", e instanceof Error ? e.message : "Upload could not finish.");
  }
}
