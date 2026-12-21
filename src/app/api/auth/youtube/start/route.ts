import { NextRequest, NextResponse } from "next/server";
import {
  buildAuthorizationUrl,
  cookieOptions,
  getYouTubeConfig,
  pkceChallenge,
  randomUrlSafe,
  YOUTUBE_STATE_COOKIE,
  YOUTUBE_VERIFIER_COOKIE,
} from "@/lib/server/youtube";

/**
 * GET /api/auth/youtube/start
 * Starts Google OAuth with a CSRF state value + PKCE verifier.
 * Both live only in short-lived httpOnly cookies.
 */
export async function GET(request: NextRequest) {
  const config = getYouTubeConfig(request);
  if (!config.configured) {
    return NextResponse.redirect(
      new URL("/accounts?youtube=not-configured", config.siteUrl),
    );
  }

  const state = randomUrlSafe();
  const verifier = randomUrlSafe(48);
  const response = NextResponse.redirect(
    buildAuthorizationUrl(config, state, await pkceChallenge(verifier)),
  );
  response.cookies.set(
    YOUTUBE_STATE_COOKIE,
    state,
    cookieOptions(request, 60 * 10),
  );
  response.cookies.set(
    YOUTUBE_VERIFIER_COOKIE,
    verifier,
    cookieOptions(request, 60 * 10),
  );
  return response;
}
