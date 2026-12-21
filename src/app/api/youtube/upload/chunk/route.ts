import { NextRequest, NextResponse } from "next/server";
import {
  assertSameOrigin,
  clearCookie,
  ensureFreshConnection,
  readConnection,
  readUploadSession,
  requireYouTubeConfig,
  uploadChunk,
  writeConnection,
  YouTubeApiError,
  YOUTUBE_CONNECTION_COOKIE,
  YOUTUBE_UPLOAD_SESSION_COOKIE,
} from "@/lib/server/youtube";

// One chunk at a time: 8 MB from the browser (16 MB hard cap).
const MAX_CHUNK_BYTES = 16 * 1024 * 1024;
const CHUNK_MULTIPLE = 256 * 1024; // Google's rule for non-final chunks

/**
 * PUT /api/youtube/upload/chunk?offset=<bytes already sent>
 * Body: the raw chunk. Postbeam forwards it to the Google
 * resumable session kept in the encrypted cookie, so a 2 GB
 * upload streams through in small pieces. Answers
 * { complete:false, receivedBytes } or { complete:true, video }.
 */
export async function PUT(request: NextRequest) {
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

    const offset = Number(request.nextUrl.searchParams.get("offset"));
    const chunk = await request.arrayBuffer();
    if (
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset >= session.totalBytes ||
      chunk.byteLength === 0 ||
      chunk.byteLength > MAX_CHUNK_BYTES ||
      offset + chunk.byteLength > session.totalBytes
    ) {
      throw new YouTubeApiError(
        "That upload chunk did not line up with the file. Please start the upload again.",
        400,
        "bad_chunk",
      );
    }
    const isFinal = offset + chunk.byteLength === session.totalBytes;
    if (!isFinal && chunk.byteLength % CHUNK_MULTIPLE !== 0) {
      throw new YouTubeApiError(
        "Upload chunks must be a multiple of 256 KB.",
        400,
        "bad_chunk_size",
      );
    }

    let { connection, changed } = await ensureFreshConnection(
      config,
      stored,
    );
    let result;
    try {
      result = await uploadChunk(
        connection.accessToken,
        session,
        chunk,
        offset,
      );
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
      result = await uploadChunk(
        connection.accessToken,
        session,
        chunk,
        offset,
      );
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
            : "The YouTube upload failed. Please try again.",
      },
      { status },
    );
    if (status === 401) {
      clearCookie(response, request, YOUTUBE_CONNECTION_COOKIE);
    }
    return response;
  }
}
