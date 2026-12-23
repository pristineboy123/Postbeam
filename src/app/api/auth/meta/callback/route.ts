import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "@/lib/server/oauthShared";
import { connectGateRedirect } from "@/lib/server/planGate";
import { requireMember } from "@/lib/server/memberSession";
import { savePlatformConnection } from "@/lib/server/scheduled";
import {
  clearCookie, exchangeMetaCode, fetchMetaProfile, getMetaConfig,
  META_PLATFORM_SCOPES, META_STATE_COOKIE, readMetaConnection, writeMetaConnection, type MetaPlatform,
  type MetaConnection,
} from "@/lib/server/meta";

function accountsRedirect(siteUrl: string, result: string) {
  return NextResponse.redirect(new URL(`/accounts?meta=${encodeURIComponent(result)}`, siteUrl));
}

export async function GET(request: NextRequest) {
  const config = getMetaConfig(request);
  if (!config.configured) return accountsRedirect(config.siteUrl, "not-configured");
  const params = request.nextUrl.searchParams;
  const error = params.get("error");
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = request.cookies.get(META_STATE_COOKIE)?.value;

  if (error) {
    const response = accountsRedirect(config.siteUrl, error === "access_denied" ? "cancelled" : "error");
    clearCookie(response, request, META_STATE_COOKIE);
    return response;
  }
  if (!code || !state || !expectedState || !timingSafeEqual(state, expectedState)) {
    const response = accountsRedirect(config.siteUrl, "invalid-state");
    clearCookie(response, request, META_STATE_COOKIE);
    return response;
  }
  const gatePlatform: MetaPlatform = state.endsWith(".instagram") ? "instagram" : "facebook";
  const gate = await connectGateRedirect(request, gatePlatform, config.siteUrl);
  if (gate) return gate;
  try {
    const token = await exchangeMetaCode(config, code);
    const profile = await fetchMetaProfile(token.accessToken);
    const platform: MetaPlatform = state.endsWith(".instagram") ? "instagram" : "facebook";
    const existing = await readMetaConnection(request, config);
    const connection: MetaConnection = {
      user: profile.user,
      pages: profile.pages,
      connectedAt: new Date().toISOString(),
      userAccessToken: token.accessToken,
      accessTokenExpiresAt: token.expiresAt,
      scope: META_PLATFORM_SCOPES[platform].join(","),
      platforms: {
        facebook: platform === "facebook" || existing?.platforms?.facebook === true,
        instagram: platform === "instagram" || existing?.platforms?.instagram === true,
      },
    };
    const auth = await requireMember(request).catch(() => null);
    if (auth) await savePlatformConnection(auth.memberId, "meta", connection, profile.pages[0]?.name ?? profile.user.name);
    const response = accountsRedirect(config.siteUrl, "connected");
    await writeMetaConnection(response, request, connection, config);
    clearCookie(response, request, META_STATE_COOKIE);
    return response;
  } catch (err) {
    console.error("Meta OAuth callback failed:", err instanceof Error ? err.message : "unknown error");
    const response = accountsRedirect(config.siteUrl, "error");
    clearCookie(response, request, META_STATE_COOKIE);
    return response;
  }
}
