import { NextRequest, NextResponse } from "next/server";
import { connectGateRedirect } from "@/lib/server/planGate";
import { randomUrlSafe } from "@/lib/server/oauthShared";
import {
  buildTikTokAuthorizationUrl, cookieOptions, getTikTokConfig, TIKTOK_STATE_COOKIE,
} from "@/lib/server/tiktok";

export async function GET(request: NextRequest) {
  const config = getTikTokConfig(request);
  const gate = await connectGateRedirect(request, "tiktok", config.siteUrl);
  if (gate) return gate;
  if (!config.configured) {
    return NextResponse.redirect(new URL("/accounts?tiktok=not-configured", config.siteUrl));
  }
  const state = randomUrlSafe();
  const forceLogin = request.nextUrl.searchParams.get("switch") === "1";
  const response = NextResponse.redirect(
    buildTikTokAuthorizationUrl(config, state, { forceLogin }),
  );
  response.cookies.set(TIKTOK_STATE_COOKIE, state, cookieOptions(request, 60 * 10));
  return response;
}
