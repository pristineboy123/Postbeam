import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import {
  clearCookie, getTikTokConfig, PlatformApiError, readTikTokConnection,
  revokeTikTokConnection, TIKTOK_CONNECTION_COOKIE,
} from "@/lib/server/tiktok";

/** POST /api/auth/tiktok/disconnect — revoke + forget TikTok. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const config = getTikTokConfig(request);
    const connection = config.configured ? await readTikTokConnection(request, config) : null;
    if (connection) await revokeTikTokConnection(config, connection);
    const response = NextResponse.json({ connected: false });
    clearCookie(response, request, TIKTOK_CONNECTION_COOKIE);
    return response;
  } catch (err) {
    const status = err instanceof PlatformApiError ? err.status : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Postbeam could not disconnect TikTok." },
      { status },
    );
  }
}
