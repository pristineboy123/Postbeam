import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import {
  clearCookie, getMetaConfig, META_CONNECTION_COOKIE, PlatformApiError,
  readMetaConnection, revokeMetaConnection, writeMetaConnection,
} from "@/lib/server/meta";

/** POST /api/auth/meta/disconnect — revoke + forget Facebook/Instagram. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const config = getMetaConfig(request);
    const connection = config.configured ? await readMetaConnection(request, config) : null;
    const platform = request.nextUrl.searchParams.get("platform");
    if (connection && (platform === "facebook" || platform === "instagram")) {
      const platforms = { facebook: connection.platforms?.facebook ?? true, instagram: connection.platforms?.instagram ?? true };
      platforms[platform] = false;
      const response = NextResponse.json({ connected: platforms.facebook || platforms.instagram, platforms });
      if (platforms.facebook || platforms.instagram) {
        await writeMetaConnection(response, request, { ...connection, platforms }, config);
      } else {
        await revokeMetaConnection(connection);
        clearCookie(response, request, META_CONNECTION_COOKIE);
      }
      return response;
    }
    if (connection) await revokeMetaConnection(connection);
    const response = NextResponse.json({ connected: false });
    clearCookie(response, request, META_CONNECTION_COOKIE);
    return response;
  } catch (err) {
    const status = err instanceof PlatformApiError ? err.status : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Postbeam could not disconnect Facebook." },
      { status },
    );
  }
}
