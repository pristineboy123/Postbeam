import { NextRequest, NextResponse } from "next/server";
import {
  clearCookie, ensureFreshLinkedInConnection, fetchLinkedInUser, getLinkedInConfig,
  LINKEDIN_CONNECTION_COOKIE, LINKEDIN_RECONNECT_MESSAGE, PlatformApiError,
  publicLinkedInConnection, readLinkedInConnection, writeLinkedInConnection,
  type LinkedInConnection,
} from "@/lib/server/linkedin";
import { backfillConnectionsFromCookies, requireMember } from "@/lib/server/memberSession";
import { loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";

export async function GET(request: NextRequest) {
  const auth = await requireMember(request).catch(() => null);
  if (auth) await backfillConnectionsFromCookies(request, auth.memberId).catch(() => []);
  const config = getLinkedInConfig(request);
  if (!config.configured) {
    return NextResponse.json({
      configured: false, connected: false,
      missing: config.missing, redirectUri: config.redirectUri,
    });
  }
  let stored = await readLinkedInConnection(request, config);
  if (!stored && auth) {
    stored = await loadPlatformConnection<LinkedInConnection>(auth.memberId, "linkedin").catch(() => null);
  }
  if (!stored) {
    return NextResponse.json({ configured: true, connected: false, redirectUri: config.redirectUri });
  }
  try {
    let { connection, changed } = await ensureFreshLinkedInConnection(config, stored);
    try {
      connection = { ...connection, user: await fetchLinkedInUser(connection.accessToken) };
      changed = true;
    } catch (err) {
      if (!(err instanceof PlatformApiError) || err.status !== 401) throw err;
      const refreshed = await ensureFreshLinkedInConnection(config, connection, true);
      connection = { ...refreshed.connection, user: await fetchLinkedInUser(refreshed.connection.accessToken) };
      changed = true;
    }
    if (auth && changed) {
      await savePlatformConnection(auth.memberId, "linkedin", connection, connection.user.name).catch(() => undefined);
    }
    const response = NextResponse.json({
      configured: true, redirectUri: config.redirectUri, ...publicLinkedInConnection(connection),
    });
    if (changed) await writeLinkedInConnection(response, request, connection, config);
    return response;
  } catch (err) {
    const reconnectRequired = err instanceof PlatformApiError && err.status === 401;
    const response = NextResponse.json({
      configured: true, connected: false, reconnectRequired,
      redirectUri: config.redirectUri,
      message: reconnectRequired
        ? LINKEDIN_RECONNECT_MESSAGE
        : err instanceof Error ? err.message : "Postbeam could not check the LinkedIn connection.",
    });
    if (reconnectRequired) clearCookie(response, request, LINKEDIN_CONNECTION_COOKIE);
    return response;
  }
}
