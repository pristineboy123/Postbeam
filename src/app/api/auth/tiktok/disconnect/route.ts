import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import {
  clearCookie, getTikTokConfig, PlatformApiError, readTikTokConnection,
  revokeTikTokConnection, TIKTOK_CONNECTION_COOKIE,
} from "@/lib/server/tiktok";
import { requireMember } from "@/lib/server/memberSession";
import { deletePlatformConnection } from "@/lib/server/scheduled";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const config = getTikTokConfig(request);
    const connection = config.configured ? await readTikTokConnection(request, config) : null;
    if (connection) await revokeTikTokConnection(config, connection);
    const auth = await requireMember(request).catch(() => null);
    if (auth) await deletePlatformConnection(auth.memberId, "tiktok");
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
