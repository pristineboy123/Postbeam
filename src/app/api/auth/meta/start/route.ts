import { NextRequest, NextResponse } from "next/server";
import { randomUrlSafe } from "@/lib/server/oauthShared";
import {
  buildMetaAuthorizationUrl, cookieOptions, getMetaConfig, META_STATE_COOKIE, type MetaPlatform,
} from "@/lib/server/meta";

/** GET /api/auth/meta/start — Facebook Login OAuth with CSRF state. */
export async function GET(request: NextRequest) {
  const config = getMetaConfig(request);
  if (!config.configured) {
    return NextResponse.redirect(new URL("/accounts?meta=not-configured", config.siteUrl));
  }
  const platform: MetaPlatform = request.nextUrl.searchParams.get("platform") === "instagram" ? "instagram" : "facebook";
  const state = `${randomUrlSafe()}.${platform}`;
  const response = NextResponse.redirect(buildMetaAuthorizationUrl(config, state, platform));
  response.cookies.set(META_STATE_COOKIE, state, cookieOptions(request, 60 * 10));
  return response;
}
