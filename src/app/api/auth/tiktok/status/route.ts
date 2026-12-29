import { NextRequest, NextResponse } from "next/server";
import {
  clearCookie, ensureFreshTikTokConnection, fetchTikTokUser, getTikTokConfig,
  isTikTokConnectionCurrent, PlatformApiError, publicTikTokConnection,
  readTikTokConnection, TIKTOK_CONNECTION_COOKIE, TIKTOK_RECONNECT_MESSAGE,
  writeTikTokConnection, type TikTokConnection,
} from "@/lib/server/tiktok";

import { backfillConnectionsFromCookies, requireMember } from "@/lib/server/memberSession";
import { deletePlatformConnection, loadPlatformConnection } from "@/lib/server/scheduled";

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
  let stored = await readTikTokConnection(request, config);
  if (!stored && auth) {
    stored = await loadPlatformConnection<TikTokConnection>(auth.memberId, "tiktok").catch(() => null);
  }
  if (stored && !(await isTikTokConnectionCurrent(config, stored))) {
    if (auth) await deletePlatformConnection(auth.memberId, "tiktok").catch(() => undefined);
    const response = NextResponse.json({
      configured: true, connected: false, reconnectRequired: true,
      redirectUri: config.redirectUri, message: TIKTOK_RECONNECT_MESSAGE,
    });
    clearCookie(response, request, TIKTOK_CONNECTION_COOKIE);
    return response;
  }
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
    if (reconnectRequired) {
      clearCookie(response, request, TIKTOK_CONNECTION_COOKIE);
      if (auth) await deletePlatformConnection(auth.memberId, "tiktok").catch(() => undefined);
    }
    return response;
  }
}
