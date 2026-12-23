import { NextRequest, NextResponse } from "next/server";
import {
  clearCookie, ensureFreshTikTokConnection, fetchTikTokUser, getTikTokConfig,
  PlatformApiError, publicTikTokConnection, readTikTokConnection,
  TIKTOK_CONNECTION_COOKIE, writeTikTokConnection,
} from "@/lib/server/tiktok";

import { backfillConnectionsFromCookies, requireMember } from "@/lib/server/memberSession";

export async function GET(request: NextRequest) {
  const auth = await requireMember(request).catch(() => null);
  if (auth) await backfillConnectionsFromCookies(request, auth.memberId).catch(() => []);
  const config = getTikTokConfig(request);
  if (!config.configured) {
    return NextResponse.json({
      configured: false, connected: false,
      missing: config.missing, redirectUri: config.redirectUri,
    });
  }
  const stored = await readTikTokConnection(request, config);
  if (!stored) {
    return NextResponse.json({ configured: true, connected: false, redirectUri: config.redirectUri });
  }
  try {
    let { connection, changed } = await ensureFreshTikTokConnection(config, stored);
    try {
      connection = { ...connection, user: await fetchTikTokUser(connection.accessToken) };
      changed = true;
    } catch (err) {
      if (!(err instanceof PlatformApiError) || err.status !== 401) throw err;
      const refreshed = await ensureFreshTikTokConnection(config, connection, true);
      connection = { ...refreshed.connection, user: await fetchTikTokUser(refreshed.connection.accessToken) };
      changed = true;
    }
    const response = NextResponse.json({
      configured: true, redirectUri: config.redirectUri, ...publicTikTokConnection(connection),
    });
    if (changed) await writeTikTokConnection(response, request, connection, config);
    return response;
  } catch (err) {
    const reconnectRequired = err instanceof PlatformApiError && err.status === 401;
    const response = NextResponse.json({
      configured: true, connected: false, reconnectRequired,
      redirectUri: config.redirectUri,
      message: err instanceof Error ? err.message : "Postbeam could not check the TikTok connection.",
    });
    if (reconnectRequired) clearCookie(response, request, TIKTOK_CONNECTION_COOKIE);
    return response;
  }
}
