import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import {
  assertSameOrigin,
  clearCookie,
  ensureFreshConnection,
  readConnection,
  requireYouTubeConfig,
  startResumableUpload,
  writeConnection,
  writeUploadSession,
  YouTubeApiError,
  YOUTUBE_CONNECTION_COOKIE,
} from "@/lib/server/youtube";
import {
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
} from "@/lib/useVideoDrop";
import { requireMember } from "@/lib/server/memberSession";
import { loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";
import type { YouTubeConnection } from "@/lib/server/youtube";

export const maxDuration = 60;

export const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; 

interface UploadInitBody {
  fileSize?: unknown;
  fileType?: unknown;
  title?: unknown;
  description?: unknown;
  tags?: unknown;
  privacyStatus?: unknown;
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "youtube");
    if (gate) return gate;
    const config = requireYouTubeConfig(request);
    let stored = await readConnection(request, config);
    if (!stored) {
      const auth = await requireMember(request).catch(() => null);
      if (auth) stored = await loadPlatformConnection<YouTubeConnection>(auth.memberId, "youtube").catch(() => null);
    }
    if (!stored) {
      throw new YouTubeApiError(
        "Connect YouTube first, then try the upload again.",
        401,
        "youtube_not_connected",
      );
    }

    const body = (await request.json().catch(() => ({}))) as UploadInitBody;
    const fileSize = Number(body.fileSize);
    const fileType =
      typeof body.fileType === "string" && body.fileType
        ? body.fileType
        : "video/*";
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    const tags = (
      Array.isArray(body.tags)
        ? body.tags.map((tag) => String(tag).trim())
        : String(body.tags ?? "")
            .split(",")
            .map((tag) => tag.trim())
    )
      .filter(Boolean)
      .slice(0, 30);
    const privacyStatus =
      body.privacyStatus === "public" || body.privacyStatus === "unlisted"
        ? body.privacyStatus
        : "private";

    if (!Number.isInteger(fileSize) || fileSize <= 0) {
      throw new YouTubeApiError(
        "Choose a video file to upload.",
        400,
        "missing_video",
      );
    }
    if (fileSize > MAX_VIDEO_UPLOAD_BYTES) {
      throw new YouTubeApiError(
        `This upload is limited to ${MAX_VIDEO_UPLOAD_LABEL}. Choose a smaller video.`,
        413,
        "video_too_large",
      );
    }
    if (!fileType.startsWith("video/") && fileType !== "application/octet-stream") {
      throw new YouTubeApiError(
        "That file is not a video — choose an MP4 or MOV instead.",
        400,
        "not_a_video",
      );
    }
    if (!title) {
      throw new YouTubeApiError(
        "Add a title before uploading.",
        400,
        "missing_title",
      );
    }
    if (title.length > 100) {
      throw new YouTubeApiError(
        "YouTube titles must be 100 characters or fewer.",
        400,
        "title_too_long",
      );
    }
    if (description.length > 5000) {
      throw new YouTubeApiError(
        "YouTube descriptions must be 5,000 characters or fewer.",
        400,
        "description_too_long",
      );
    }

    const input = {
      fileSize,
      fileType,
      title,
      description,
      tags,
      privacyStatus,
    } as const;

    let { connection, changed } = await ensureFreshConnection(
      config,
      stored,
    );
    let sessionUrl: string;
    try {
      sessionUrl = await startResumableUpload(connection.accessToken, input);
    } catch (error) {
      if (!(error instanceof YouTubeApiError) || error.status !== 401) {
        throw error;
      }
      const refreshed = await ensureFreshConnection(
        config,
        connection,
        true,
      );
      connection = refreshed.connection;
      changed = true;
      sessionUrl = await startResumableUpload(connection.accessToken, input);
    }

    const response = NextResponse.json({
      started: true,
      totalBytes: fileSize,
      chunkBytes: UPLOAD_CHUNK_BYTES,
      maxBytes: MAX_VIDEO_UPLOAD_BYTES,
    });
    await writeUploadSession(
      response,
      request,
      {
        sessionUrl,
        totalBytes: fileSize,
        fileType,
        privacyStatus,
        startedAt: new Date().toISOString(),
      },
      config,
    );
    if (changed) {
      await writeConnection(response, request, connection, config);
    }
    const auth2 = await requireMember(request).catch(() => null);
    if (auth2) await savePlatformConnection(auth2.memberId, "youtube", connection, connection.channel.title);
    return response;
  } catch (error) {
    const status = error instanceof YouTubeApiError ? error.status : 502;
    const response = NextResponse.json(
      {
        started: false,
        error:
          error instanceof Error
            ? error.message
            : "The YouTube upload could not start. Please try again.",
      },
      { status },
    );
    if (status === 401) {
      clearCookie(response, request, YOUTUBE_CONNECTION_COOKIE);
    }
    return response;
  }
}
