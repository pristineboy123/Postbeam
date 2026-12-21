import { NextRequest, NextResponse } from "next/server";
import { randomUrlSafe } from "@/lib/server/oauthShared";
import {
  buildTikTokAuthorizationUrl, cookieOptions, getTikTokConfig, TIKTOK_STATE_COOKIE,
} from "@/lib/server/tiktok";

/** GET /api/auth/tiktok/start — TikTok Login Kit OAuth with CSRF state. */
export async function GET(request: NextRequest) {
  const config = getTikTokConfig(request);
  if (!config.configured) {
    return NextResponse.redirect(new URL("/accounts?tiktok=not-configured", config.siteUrl));
  }
  const state = randomUrlSafe();
  const response = NextResponse.redirect(buildTikTokAuthorizationUrl(config, state));
  response.cookies.set(TIKTOK_STATE_COOKIE, state, cookieOptions(request, 60 * 10));
  return response;
}
