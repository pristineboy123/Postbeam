import { NextRequest, NextResponse } from "next/server";
import {
  clearCookie,
  exchangeAuthorizationCode,
  fetchOwnChannel,
  getYouTubeConfig,
  readConnection,
  timingSafeEqual,
  writeConnection,
  YOUTUBE_STATE_COOKIE,
  YOUTUBE_VERIFIER_COOKIE,
  type YouTubeConnection,
} from "@/lib/server/youtube";

function accountsRedirect(siteUrl: string, result: string) {
  return NextResponse.redirect(
    new URL(`/accounts?youtube=${encodeURIComponent(result)}`, siteUrl),
  );
}

/**
 * GET /api/auth/youtube/callback
 * Google returns here after consent. We verify state, exchange
 * the one-time code server-side, read the member's channel, and
 * store the encrypted connection in an httpOnly cookie.
 */
export async function GET(request: NextRequest) {
  const config = getYouTubeConfig(request);
  if (!config.configured) {
    return accountsRedirect(config.siteUrl, "not-configured");
  }

  const params = request.nextUrl.searchParams;
  const googleError = params.get("error");
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = request.cookies.get(YOUTUBE_STATE_COOKIE)?.value;
  const verifier = request.cookies.get(YOUTUBE_VERIFIER_COOKIE)?.value;

  if (googleError) {
    const response = accountsRedirect(
      config.siteUrl,
      googleError === "access_denied" ? "cancelled" : "error",
    );
    clearCookie(response, request, YOUTUBE_STATE_COOKIE);
    clearCookie(response, request, YOUTUBE_VERIFIER_COOKIE);
    return response;
  }

  if (
    !code ||
    !state ||
    !expectedState ||
    !verifier ||
    !timingSafeEqual(state, expectedState)
  ) {
    const response = accountsRedirect(config.siteUrl, "invalid-state");
    clearCookie(response, request, YOUTUBE_STATE_COOKIE);
    clearCookie(response, request, YOUTUBE_VERIFIER_COOKIE);
    return response;
  }

  try {
    const token = await exchangeAuthorizationCode(config, code, verifier);
    const accessToken = token.access_token as string;
    const channel = await fetchOwnChannel(accessToken);
    const previous = await readConnection(request, config);
    const connection: YouTubeConnection = {
      channel,
      connectedAt: new Date().toISOString(),
      accessToken,
      // Google normally returns a refresh token because we ask
      // for offline access + consent. Keep the previous one for
      // the same channel if Google omits it on a reconnect.
      refreshToken:
        token.refresh_token ||
        (previous?.channel.id === channel.id ? previous.refreshToken : null),
      accessTokenExpiresAt: Date.now() + (token.expires_in ?? 3600) * 1000,
      scope: token.scope || "",
    };

    const response = accountsRedirect(config.siteUrl, "connected");
    await writeConnection(response, request, connection, config);
    clearCookie(response, request, YOUTUBE_STATE_COOKIE);
    clearCookie(response, request, YOUTUBE_VERIFIER_COOKIE);
    return response;
  } catch (error) {
    console.error(
      "YouTube OAuth callback failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    const response = accountsRedirect(config.siteUrl, "error");
    clearCookie(response, request, YOUTUBE_STATE_COOKIE);
    clearCookie(response, request, YOUTUBE_VERIFIER_COOKIE);
    return response;
  }
}
