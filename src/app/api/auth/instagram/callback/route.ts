import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "@/lib/server/oauthShared";
import { connectGateRedirect } from "@/lib/server/planGate";
import { requireMember } from "@/lib/server/memberSession";
import { savePlatformConnection } from "@/lib/server/scheduled";
import {
  clearCookie, exchangeInstagramCode, fetchInstagramProfile,
  getInstagramConfig, INSTAGRAM_STATE_COOKIE, writeInstagramConnection,
  type InstagramConnection,
} from "@/lib/server/instagram";

function accountsRedirect(siteUrl: string, result: string) {
  return NextResponse.redirect(new URL(`/accounts?instagram=${encodeURIComponent(result)}`, siteUrl));
}

export async function GET(request: NextRequest) {
  const config = getInstagramConfig(request);
  if (!config.configured) return accountsRedirect(config.siteUrl, "not-configured");
  const params = request.nextUrl.searchParams;
  const error = params.get("error");
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = request.cookies.get(INSTAGRAM_STATE_COOKIE)?.value;

  if (error) {
    const response = accountsRedirect(config.siteUrl, error === "access_denied" ? "cancelled" : "error");
    clearCookie(response, request, INSTAGRAM_STATE_COOKIE);
    return response;
  }
  if (!code || !state || !expectedState || !timingSafeEqual(state, expectedState)) {
    const response = accountsRedirect(config.siteUrl, "invalid-state");
    clearCookie(response, request, INSTAGRAM_STATE_COOKIE);
    return response;
  }
  const gate = await connectGateRedirect(request, "instagram", config.siteUrl);
  if (gate) return gate;
  try {
    const token = await exchangeInstagramCode(config, code);
    const user = await fetchInstagramProfile(token.accessToken);
    const connection: InstagramConnection = {
      user,
      connectedAt: new Date().toISOString(),
      accessToken: token.accessToken,
      accessTokenExpiresAt: token.expiresAt,
      scope: token.scope,
    };
    const auth = await requireMember(request).catch(() => null);
    if (auth) {
      await savePlatformConnection(
        auth.memberId, "instagram", connection,
        user.username ? `@${user.username}` : user.name ?? "Instagram",
      );
    }
    const response = accountsRedirect(config.siteUrl, "connected");
    await writeInstagramConnection(response, request, connection, config);
    clearCookie(response, request, INSTAGRAM_STATE_COOKIE);
    return response;
  } catch (err) {
    console.error("Instagram OAuth callback failed:", err instanceof Error ? err.message : "unknown error");
    const response = accountsRedirect(config.siteUrl, "error");
    clearCookie(response, request, INSTAGRAM_STATE_COOKIE);
    return response;
  }
}
