import { NextRequest, NextResponse } from "next/server";
import {
  clearCookie,
  ensureFreshConnection,
  fetchOwnChannel,
  fetchRecentVideos,
  getYouTubeConfig,
  publicConnection,
  readConnection,
  writeConnection,
  YouTubeApiError,
  YOUTUBE_CONNECTION_COOKIE,
} from "@/lib/server/youtube";

/**
 * GET /api/youtube/channel
 * Real channel stats + recent video statistics for Beam's
 * analytics adapter. The OAuth token stays on the server.
 */
export async function GET(request: NextRequest) {
  const config = getYouTubeConfig(request);
  if (!config.configured) {
    return NextResponse.json(
      { connected: false, configured: false },
      { status: 503 },
    );
  }

  const stored = await readConnection(request, config);
  if (!stored) {
    return NextResponse.json({ connected: false }, { status: 401 });
  }

  try {
    let { connection, changed } = await ensureFreshConnection(
      config,
      stored,
    );
    let channel;
    let videos;
    try {
      channel = await fetchOwnChannel(connection.accessToken);
      videos = await fetchRecentVideos(connection.accessToken, channel, 50);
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
      channel = await fetchOwnChannel(connection.accessToken);
      videos = await fetchRecentVideos(connection.accessToken, channel, 50);
    }

    connection = { ...connection, channel };
    const response = NextResponse.json({
      ...publicConnection(connection),
      stats: {
        platform: "youtube",
        handle: channel.handle || channel.title,
        followers: channel.subscriberCount ?? 0,
        totalViews: channel.viewCount ?? 0,
        postCount: channel.videoCount ?? videos.length,
      },
      videos: videos.map((video) => ({ platform: "youtube", ...video })),
    });
    if (changed) {
      await writeConnection(response, request, connection, config);
    }
    return response;
  } catch (error) {
    const status = error instanceof YouTubeApiError ? error.status : 502;
    const response = NextResponse.json(
      {
        connected: false,
        error:
          error instanceof Error
            ? error.message
            : "Postbeam could not read the YouTube channel.",
      },
      { status },
    );
    if (status === 401) {
      clearCookie(response, request, YOUTUBE_CONNECTION_COOKIE);
    }
    return response;
  }
}
