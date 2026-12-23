import { NextRequest, NextResponse } from "next/server";
import { connectGateRedirect } from "@/lib/server/planGate";
import { requireMember } from "@/lib/server/memberSession";
import { savePlatformConnection } from "@/lib/server/scheduled";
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

export async function GET(request: NextRequest) {
  const config = getYouTubeConfig(request);
  const gate = await connectGateRedirect(request, "youtube", config.siteUrl);
  if (gate) return gate;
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
      refreshToken:
        token.refresh_token ||
        (previous?.channel.id === channel.id ? previous.refreshToken : null),
      accessTokenExpiresAt: Date.now() + (token.expires_in ?? 3600) * 1000,
      scope: token.scope || "",
    };

    const auth = await requireMember(request).catch(() => null);
    if (auth) await savePlatformConnection(auth.memberId, "youtube", connection, channel.title);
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
