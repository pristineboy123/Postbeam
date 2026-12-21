import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import {
  clearCookie, getMetaConfig, META_CONNECTION_COOKIE, PlatformApiError,
  readMetaConnection, revokeMetaConnection,
} from "@/lib/server/meta";

/** POST /api/auth/meta/disconnect — revoke + forget Facebook/Instagram. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const config = getMetaConfig(request);
    const connection = config.configured ? await readMetaConnection(request, config) : null;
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
