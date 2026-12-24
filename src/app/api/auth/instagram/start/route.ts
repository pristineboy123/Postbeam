import { NextRequest, NextResponse } from "next/server";
import { connectGateRedirect } from "@/lib/server/planGate";
import { randomUrlSafe } from "@/lib/server/oauthShared";
import {
  buildInstagramAuthorizationUrl, cookieOptions, getInstagramConfig,
  INSTAGRAM_STATE_COOKIE,
} from "@/lib/server/instagram";

export async function GET(request: NextRequest) {
  const config = getInstagramConfig(request);
  if (!config.configured) {
    return NextResponse.redirect(new URL("/accounts?instagram=not-configured", config.siteUrl));
  }
  const gate = await connectGateRedirect(request, "instagram", config.siteUrl);
  if (gate) return gate;
  const state = randomUrlSafe();
  const response = NextResponse.redirect(buildInstagramAuthorizationUrl(config, state));
  response.cookies.set(INSTAGRAM_STATE_COOKIE, state, cookieOptions(request, 60 * 10));
  return response;
}
