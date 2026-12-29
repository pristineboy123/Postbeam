import { NextRequest, NextResponse } from "next/server";
import {
  clearCookie,
  ensureFreshConnection,
  fetchOwnChannel,
  getYouTubeConfig,
  publicConnection,
  readConnection,
  writeConnection,
  YouTubeApiError,
  YOUTUBE_CONNECTION_COOKIE,
  type YouTubeConnection,
} from "@/lib/server/youtube";

import { backfillConnectionsFromCookies, requireMember } from "@/lib/server/memberSession";

export async function GET(request: NextRequest) {
  const auth = await requireMember(request).catch(() => null);
  if (auth) await backfillConnectionsFromCookies(request, auth.memberId).catch(() => []);
  const config = getYouTubeConfig(request);
  if (!config.configured) {
    return NextResponse.json({
      configured: false,
      connected: false,
      missing: config.missing,
      redirectUri: config.redirectUri,
    });
  }

  let stored = await readConnection(request, config);
  if (!stored && auth) {
    const { loadPlatformConnection } = await import("@/lib/server/scheduled");
    stored = await loadPlatformConnection<YouTubeConnection>(auth.memberId, "youtube").catch(() => null);
  }
  if (!stored) {
    return NextResponse.json({
      configured: true,
      connected: false,
      redirectUri: config.redirectUri,
    });
  }

  try {
    let { connection, changed } = await ensureFreshConnection(
      config,
      stored,
    );
    try {
      connection = {
        ...connection,
        channel: await fetchOwnChannel(connection.accessToken),
      };
      changed = true;
    } catch (error) {
      if (!(error instanceof YouTubeApiError) || error.status !== 401) {
        throw error;
      }
      const refreshed = await ensureFreshConnection(
        config,
        connection,
        true,
      );
      connection = {
        ...refreshed.connection,
        channel: await fetchOwnChannel(refreshed.connection.accessToken),
      };
      changed = true;
    }

    const response = NextResponse.json({
      configured: true,
      redirectUri: config.redirectUri,
      ...publicConnection(connection),
    });
    if (changed) {
      await writeConnection(response, request, connection, config);
    }
    return response;
  } catch (error) {
    const reconnectRequired =
      error instanceof YouTubeApiError && error.status === 401;
    const response = NextResponse.json({
      configured: true,
      connected: false,
      reconnectRequired,
      redirectUri: config.redirectUri,
      message:
        error instanceof Error
          ? error.message
          : "Postbeam could not check the YouTube connection.",
    });
    if (reconnectRequired) {
      clearCookie(response, request, YOUTUBE_CONNECTION_COOKIE);
      if (auth) {
        const { deletePlatformConnection } = await import("@/lib/server/scheduled");
        await deletePlatformConnection(auth.memberId, "youtube").catch(() => undefined);
      }
    }
    return response;
  }
}
