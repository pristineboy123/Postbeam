import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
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
  describeFetchFailure,
  type YouTubeConnection,
} from "@/lib/server/youtube";
import { requireMember } from "@/lib/server/memberSession";
import { loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";

export const maxDuration = 300;

const MAX_CHUNK_BYTES = 16 * 1024 * 1024;
const CHUNK_MULTIPLE = 256 * 1024; 

export async function PUT(request: NextRequest) {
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
    const session = await readUploadSession(request, config);
    if (!session) {
      throw new YouTubeApiError(
        "This upload session expired. Please start the upload again.",
        410,
        "upload_session_expired",
      );
    }

    const offset = Number(request.nextUrl.searchParams.get("offset"));
    let chunk: ArrayBuffer;
    try {
      chunk = await request.arrayBuffer();
    } catch (error) {
      throw new YouTubeApiError(
        `This upload chunk did not arrive complete — ${describeFetchFailure(error)}. Postbeam will retry it.`,
        502,
        "youtube_chunk_dropped",
        { retryable: true },
      );
    }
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
      const auth = await requireMember(request).catch(() => null);
      if (auth) await savePlatformConnection(auth.memberId, "youtube", connection, connection.channel.title).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const status = error instanceof YouTubeApiError ? error.status : 502;
    const response = NextResponse.json(
      {
        complete: false,
        code: error instanceof YouTubeApiError ? error.code : "youtube_upload_error",
        error:
          error instanceof Error
            ? error.message
            : "The YouTube upload failed. Please try again.",
      },
      { status },
    );
    if (
      status === 401 &&
      error instanceof YouTubeApiError &&
      (error.code === "youtube_reconnect_required" || error.code === "youtube_not_connected")
    ) {
      clearCookie(response, request, YOUTUBE_CONNECTION_COOKIE);
    }
    return response;
  }
}
