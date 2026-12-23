import { NextRequest, NextResponse } from "next/server";
import { connectGateRedirect } from "@/lib/server/planGate";
import { requireMember } from "@/lib/server/memberSession";
import { savePlatformConnection } from "@/lib/server/scheduled";
import { timingSafeEqual } from "@/lib/server/oauthShared";
import {
  clearCookie, exchangeTikTokCode, fetchTikTokUser, getTikTokConfig, tiktokClientKeyFingerprint,
  TIKTOK_STATE_COOKIE, writeTikTokConnection, type TikTokConnection,
} from "@/lib/server/tiktok";

function accountsRedirect(siteUrl: string, result: string) {
  return NextResponse.redirect(new URL(`/accounts?tiktok=${encodeURIComponent(result)}`, siteUrl));
}

export async function GET(request: NextRequest) {
  const config = getTikTokConfig(request);
  const gate = await connectGateRedirect(request, "tiktok", config.siteUrl);
  if (gate) return gate;
  if (!config.configured) return accountsRedirect(config.siteUrl, "not-configured");
  const params = request.nextUrl.searchParams;
  const error = params.get("error");
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = request.cookies.get(TIKTOK_STATE_COOKIE)?.value;

  if (error) {
    const response = accountsRedirect(config.siteUrl, error === "access_denied" ? "cancelled" : "error");
    clearCookie(response, request, TIKTOK_STATE_COOKIE);
    return response;
  }
  if (!code || !state || !expectedState || !timingSafeEqual(state, expectedState)) {
    const response = accountsRedirect(config.siteUrl, "invalid-state");
    clearCookie(response, request, TIKTOK_STATE_COOKIE);
    return response;
  }
  try {
    const token = await exchangeTikTokCode(config, code);
    const accessToken = token.access_token as string;
    const user = await fetchTikTokUser(accessToken);
    const connection: TikTokConnection = {
      user,
      connectedAt: new Date().toISOString(),
      accessToken,
      refreshToken: token.refresh_token ?? null,
      accessTokenExpiresAt: Date.now() + (token.expires_in ?? 86400) * 1000,
      scope: token.scope || "",
      clientKeyFingerprint: await tiktokClientKeyFingerprint(config.clientKey),
    };
    const auth = await requireMember(request).catch(() => null);
    if (auth) await savePlatformConnection(auth.memberId, "tiktok", connection, user.displayName);
    const response = accountsRedirect(config.siteUrl, "connected");
    await writeTikTokConnection(response, request, connection, config);
    clearCookie(response, request, TIKTOK_STATE_COOKIE);
    return response;
  } catch (err) {
    console.error("TikTok OAuth callback failed:", err instanceof Error ? err.message : "unknown error");
    const response = accountsRedirect(config.siteUrl, "error");
    clearCookie(response, request, TIKTOK_STATE_COOKIE);
    return response;
  }
}
