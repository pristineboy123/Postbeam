import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { requireMember } from "@/lib/server/memberSession";
import {
  createR2MultipartUpload,
  getR2Config,
  presignR2PartUrls,
  presignR2Url,
} from "@/lib/server/storage";
import {
  MULTIPART_PART_BYTES,
  MULTIPART_THRESHOLD_BYTES,
  planUploadParts,
} from "@/lib/storagePath";

export const maxDuration = 60;

/**
 * Start a direct browser upload. With R2 configured, returns presigned
 * multipart part URLs (large videos) or a single presigned PUT (small
 * files/thumbnails). Without R2 keys, tells the client to use the
 * existing Vercel Blob flow. The object key gets a random suffix so a
 * retry never overwrites another upload.
 */
export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) {
    return NextResponse.json({ error: "Sign in with Google first, then upload." }, { status: 401 });
  }
  if (auth.member?.blocked) {
    return NextResponse.json({ error: "Your Postbeam account is suspended." }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    pathname?: string; contentType?: string; fileSize?: number;
  };
  const pathname = body.pathname ?? "";
  const contentType = body.contentType || "video/mp4";
  const fileSize = Number(body.fileSize ?? 0);
  if (!pathname.startsWith(`scheduled/${auth.memberId}/`) || pathname.includes("..")) {
    return NextResponse.json({ error: "That upload path does not belong to your account." }, { status: 403 });
  }
  const isThumbnail = pathname.includes("/thumb-");
  if (isThumbnail) {
    if (!/^image\/(jpeg|png|webp)$/.test(contentType) || fileSize <= 0 || fileSize > 2 * 1024 * 1024) {
      return NextResponse.json({ error: "That thumbnail must be a JPG, PNG or WebP under 2MB." }, { status: 400 });
    }
  } else if (!contentType.startsWith("video/") || fileSize <= 0 || fileSize > 2 * 1024 * 1024 * 1024) {
    return NextResponse.json({ error: "Pick a video file under 2GB." }, { status: 400 });
  }

  const config = getR2Config();
  if (!config) return NextResponse.json({ provider: "blob" });

  const suffix = Math.random().toString(36).slice(2, 10);
  const dot = pathname.lastIndexOf(".");
  const key = dot > pathname.lastIndexOf("/")
    ? `${pathname.slice(0, dot)}-${suffix}${pathname.slice(dot)}`
    : `${pathname}-${suffix}`;
  try {
    if (fileSize <= MULTIPART_THRESHOLD_BYTES) {
      return NextResponse.json({
        provider: "r2",
        mode: "single",
        pathname: `r2:${key}`,
        putUrl: presignR2Url(config, "PUT", key, 3600),
      });
    }
    const uploadId = await createR2MultipartUpload(config, key, contentType);
    const parts = planUploadParts(fileSize);
    return NextResponse.json({
      provider: "r2",
      mode: "multipart",
      pathname: `r2:${key}`,
      uploadId,
      partSize: MULTIPART_PART_BYTES,
      partUrls: presignR2PartUrls(config, key, uploadId, parts.length),
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Upload could not start." },
      { status: 502 },
    );
  }
}
