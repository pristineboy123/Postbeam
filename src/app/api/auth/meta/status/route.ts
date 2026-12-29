import { NextRequest, NextResponse } from "next/server";
import {
  clearCookie, fetchMetaProfile, getMetaConfig, META_CONNECTION_COOKIE,
  PlatformApiError, publicMetaConnection, readMetaConnection, resolveSelectedPageId, selectedMetaPage, writeMetaConnection,
  type MetaConnection,
} from "@/lib/server/meta";

import { backfillConnectionsFromCookies, requireMember } from "@/lib/server/memberSession";

export async function GET(request: NextRequest) {
  const auth = await requireMember(request).catch(() => null);
  if (auth) await backfillConnectionsFromCookies(request, auth.memberId).catch(() => []);
  const config = getMetaConfig(request);
  if (!config.configured) {
    return NextResponse.json({
      configured: false, connected: false,
      missing: config.missing, redirectUri: config.redirectUri,
    });
  }
  // Cookie first, then the member's saved Neon connection (same fallback the
  // publish routes use) so a new browser still sees the connected account.
  let stored = await readMetaConnection(request, config);
  if (!stored && auth) {
    const { loadPlatformConnection } = await import("@/lib/server/scheduled");
    stored = await loadPlatformConnection<MetaConnection>(auth.memberId, "meta").catch(() => null);
  }
  if (!stored) {
    return NextResponse.json({ configured: true, connected: false, redirectUri: config.redirectUri });
  }
  try {
    const profile = await fetchMetaProfile(stored.userAccessToken);
    const merged = { ...stored, user: profile.user, pages: profile.pages };
    const connection = { ...merged, selectedPageId: resolveSelectedPageId(merged) };
    if (auth) {
      const { savePlatformConnection } = await import("@/lib/server/scheduled");
      await savePlatformConnection(auth.memberId, "meta", connection, selectedMetaPage(connection)?.name ?? connection.user.name).catch(() => false);
    }
    const response = NextResponse.json({
      configured: true, redirectUri: config.redirectUri, ...publicMetaConnection(connection),
    });
    await writeMetaConnection(response, request, connection, config);
    return response;
  } catch (err) {
    const reconnectRequired = err instanceof PlatformApiError && err.status === 401;
    const response = NextResponse.json({
      configured: true, connected: false, reconnectRequired,
      redirectUri: config.redirectUri,
      message: err instanceof Error ? err.message : "Postbeam could not check the Facebook connection.",
    });
    if (reconnectRequired) {
      clearCookie(response, request, META_CONNECTION_COOKIE);
      if (auth) {
        const { deletePlatformConnection } = await import("@/lib/server/scheduled");
        await deletePlatformConnection(auth.memberId, "meta").catch(() => undefined);
      }
    }
    return response;
  }
}
