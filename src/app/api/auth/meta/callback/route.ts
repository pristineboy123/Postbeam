import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "@/lib/server/oauthShared";
import { connectGateRedirect } from "@/lib/server/planGate";
import { requireMember } from "@/lib/server/memberSession";
import { savePlatformConnection } from "@/lib/server/scheduled";
import {
  clearCookie, exchangeMetaCode, fetchMetaProfile, getMetaConfig,
  META_PLATFORM_SCOPES, META_STATE_COOKIE, readMetaConnection, resolveSelectedPageId, selectedMetaPage, writeMetaConnection, type MetaPlatform,
  type MetaConnection,
} from "@/lib/server/meta";
import {
  exchangeInstagramCode, fetchInstagramProfile, getInstagramConfig,
  INSTAGRAM_STATE_COOKIE, writeInstagramConnection,
  type InstagramConnection,
} from "@/lib/server/instagram";

function accountsRedirect(siteUrl: string, result: string, platform: MetaPlatform = "facebook", detail?: string) {
  const key = platform === "instagram" ? "instagram" : "meta";
  const url = new URL(`/accounts?${key}=${encodeURIComponent(result)}`, siteUrl);
  if (detail) url.searchParams.set("detail", detail.slice(0, 300));
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const config = getMetaConfig(request);
  if (!config.configured) return accountsRedirect(config.siteUrl, "not-configured");
  const params = request.nextUrl.searchParams;
  const error = params.get("error");
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = request.cookies.get(META_STATE_COOKIE)?.value;

  const intent: MetaPlatform = state?.endsWith(".instagram") ? "instagram" : "facebook";
  if (error) {
    const response = accountsRedirect(config.siteUrl, error === "access_denied" ? "cancelled" : "error", intent);
    clearCookie(response, request, META_STATE_COOKIE);
    clearCookie(response, request, INSTAGRAM_STATE_COOKIE);
    return response;
  }
  if (!code || !state || !expectedState || !timingSafeEqual(state, expectedState)) {
    const response = accountsRedirect(config.siteUrl, "invalid-state", intent);
    clearCookie(response, request, META_STATE_COOKIE);
    clearCookie(response, request, INSTAGRAM_STATE_COOKIE);
    return response;
  }
  const gatePlatform: MetaPlatform = state.endsWith(".instagram") ? "instagram" : "facebook";
  const gate = await connectGateRedirect(request, gatePlatform, config.siteUrl);
  if (gate) return gate;
  if (gatePlatform === "instagram") {
    // Meta Unified Login: system-user token + assigned Instagram account.
    try {
      const igConfig = getInstagramConfig(request);
      if (!igConfig.configured) return accountsRedirect(config.siteUrl, "not-configured", "instagram");
      const token = await exchangeInstagramCode(igConfig, code);
      const { user, clientBusinessId } = await fetchInstagramProfile(token.accessToken);
      const connection: InstagramConnection = {
        user,
        connectedAt: new Date().toISOString(),
        accessToken: token.accessToken,
        accessTokenExpiresAt: token.expiresAt,
        scope: token.scope,
        clientBusinessId,
        tokenType: "system_user",
      };
      const auth = await requireMember(request).catch(() => null);
      if (auth) {
        await savePlatformConnection(
          auth.memberId, "instagram", connection,
          user.username ? `@${user.username}` : user.name ?? "Instagram",
        );
      }
      const response = accountsRedirect(config.siteUrl, "connected", "instagram");
      await writeInstagramConnection(response, request, connection, igConfig);
      clearCookie(response, request, META_STATE_COOKIE);
      clearCookie(response, request, INSTAGRAM_STATE_COOKIE);
      return response;
    } catch (err) {
      const detail = err instanceof Error ? err.message : "unknown error";
      console.error("Instagram Unified Login callback failed:", detail);
      const response = accountsRedirect(config.siteUrl, "error", "instagram", detail);
      clearCookie(response, request, META_STATE_COOKIE);
      clearCookie(response, request, INSTAGRAM_STATE_COOKIE);
      return response;
    }
  }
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
      selectedPageId: existing?.selectedPageId && profile.pages.some((pg) => pg.id === existing.selectedPageId)
        ? existing.selectedPageId
        : profile.pages.length === 1 ? profile.pages[0].id : null,
    };
    const auth = await requireMember(request).catch(() => null);
    if (auth) await savePlatformConnection(auth.memberId, "meta", connection, selectedMetaPage(connection)?.name ?? profile.user.name);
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
