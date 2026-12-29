import { NextRequest, NextResponse } from "next/server";
import {
  clearCookie, fetchInstagramProfile, getInstagramConfig,
  INSTAGRAM_CONNECTION_COOKIE, PlatformApiError, publicInstagramConnection,
  readInstagramConnection, writeInstagramConnection, type InstagramConnection,
} from "@/lib/server/instagram";
import { backfillConnectionsFromCookies, requireMember } from "@/lib/server/memberSession";

export async function GET(request: NextRequest) {
  const auth = await requireMember(request).catch(() => null);
  if (auth) await backfillConnectionsFromCookies(request, auth.memberId).catch(() => []);
  const config = getInstagramConfig(request);
  if (!config.configured) {
    return NextResponse.json({
      configured: false, connected: false,
      missing: config.missing, redirectUri: config.redirectUri,
    });
  }
  let stored = await readInstagramConnection(request, config);
  if (!stored && auth) {
    const { loadPlatformConnection } = await import("@/lib/server/scheduled");
    stored = await loadPlatformConnection<InstagramConnection>(auth.memberId, "instagram").catch(() => null);
  }
  if (!stored) {
    return NextResponse.json({ configured: true, connected: false, redirectUri: config.redirectUri });
  }
  try {
    const { user, clientBusinessId } = await fetchInstagramProfile(stored.accessToken);
    const connection = { ...stored, user, clientBusinessId: clientBusinessId ?? stored.clientBusinessId ?? null };
    const response = NextResponse.json({
      configured: true, redirectUri: config.redirectUri,
      ...publicInstagramConnection(connection),
    });
    await writeInstagramConnection(response, request, connection, config);
    return response;
  } catch (err) {
    const reconnectRequired = err instanceof PlatformApiError && err.status === 401;
    const response = NextResponse.json({
      configured: true, connected: false, reconnectRequired,
      redirectUri: config.redirectUri,
      message: err instanceof Error ? err.message : "Postbeam could not check the Instagram connection.",
    });
    if (reconnectRequired) {
      clearCookie(response, request, INSTAGRAM_CONNECTION_COOKIE);
      if (auth) {
        const { deletePlatformConnection } = await import("@/lib/server/scheduled");
        await deletePlatformConnection(auth.memberId, "instagram").catch(() => undefined);
      }
    }
    return response;
  }
}
