import { NextRequest, NextResponse } from "next/server";
import {
  assertSameOrigin,
  clearCookie,
  ensureFreshConnection,
  readConnection,
  readUploadSession,
  requireYouTubeConfig,
  uploadStatus,
  writeConnection,
  YouTubeApiError,
  YOUTUBE_CONNECTION_COOKIE,
  YOUTUBE_UPLOAD_SESSION_COOKIE,
} from "@/lib/server/youtube";

/**
 * POST /api/youtube/upload/status
 * Ask Google how many bytes of the current upload it has, so
 * the browser can resume from the right byte after a dropped
 * connection instead of starting a 2 GB file over.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const config = requireYouTubeConfig(request);
    const stored = await readConnection(request, config);
    if (!stored) {
      throw new YouTubeApiError(
        "Connect YouTube first, then try the upload again.",
        401,
        "youtube_not_connected",
      );
    }
    const session = await readUploadSession(request, config);
    if (!session) {
      throw new YouTubeApiError(
        "This upload session expired. Please start the upload again.",
        410,
        "upload_session_expired",
      );
    }

    let { connection, changed } = await ensureFreshConnection(
      config,
      stored,
    );
    let result;
    try {
      result = await uploadStatus(connection.accessToken, session);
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
      result = await uploadStatus(connection.accessToken, session);
    }

    const response = NextResponse.json(
      result.complete
        ? { complete: true, uploaded: true, video: result.video }
        : { complete: false, receivedBytes: result.receivedBytes },
    );
    if (result.complete) {
      clearCookie(response, request, YOUTUBE_UPLOAD_SESSION_COOKIE);
    }
    if (changed) {
      await writeConnection(response, request, connection, config);
    }
    return response;
  } catch (error) {
    const status = error instanceof YouTubeApiError ? error.status : 502;
    const response = NextResponse.json(
      {
        complete: false,
        error:
          error instanceof Error
            ? error.message
            : "Postbeam could not check the upload. Please try again.",
      },
      { status },
    );
    if (status === 401) {
      clearCookie(response, request, YOUTUBE_CONNECTION_COOKIE);
    }
    return response;
  }
}
