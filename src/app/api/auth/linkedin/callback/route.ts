import { NextRequest, NextResponse } from "next/server";
import { connectGateRedirect } from "@/lib/server/planGate";
import { requireMember } from "@/lib/server/memberSession";
import { savePlatformConnection } from "@/lib/server/scheduled";
import { timingSafeEqual } from "@/lib/server/oauthShared";
import {
  clearCookie, exchangeLinkedInCode, fetchLinkedInUser, getLinkedInConfig,
  LINKEDIN_STATE_COOKIE, writeLinkedInConnection, type LinkedInConnection,
} from "@/lib/server/linkedin";

function accountsRedirect(siteUrl: string, result: string, detail?: string) {
  const url = new URL(`/accounts?linkedin=${encodeURIComponent(result)}`, siteUrl);
  if (detail) url.searchParams.set("detail", detail.slice(0, 300));
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const config = getLinkedInConfig(request);
  const gate = await connectGateRedirect(request, "linkedin", config.siteUrl);
  if (gate) return gate;
  if (!config.configured) return accountsRedirect(config.siteUrl, "not-configured");
  const params = request.nextUrl.searchParams;
  const error = params.get("error");
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = request.cookies.get(LINKEDIN_STATE_COOKIE)?.value;

  if (error) {
    const cancelled = error === "user_cancelled_login" || error === "user_cancelled_authorize";
    const response = accountsRedirect(
      config.siteUrl,
      cancelled ? "cancelled" : "error",
      cancelled ? undefined : params.get("error_description") ?? undefined,
    );
    clearCookie(response, request, LINKEDIN_STATE_COOKIE);
    return response;
  }
  if (!code || !state || !expectedState || !timingSafeEqual(state, expectedState)) {
    const response = accountsRedirect(config.siteUrl, "invalid-state");
    clearCookie(response, request, LINKEDIN_STATE_COOKIE);
    return response;
  }
  try {
    const token = await exchangeLinkedInCode(config, code);
    const accessToken = token.access_token as string;
    const user = await fetchLinkedInUser(accessToken);
    const connection: LinkedInConnection = {
      user,
      connectedAt: new Date().toISOString(),
      accessToken,
      refreshToken: token.refresh_token ?? null,
      refreshTokenExpiresAt: token.refresh_token_expires_in
        ? Date.now() + token.refresh_token_expires_in * 1000
        : null,
      accessTokenExpiresAt: Date.now() + (token.expires_in ?? 5184000) * 1000,
      scope: token.scope || "",
    };
    const auth = await requireMember(request).catch(() => null);
    if (auth) await savePlatformConnection(auth.memberId, "linkedin", connection, user.name);
    const response = accountsRedirect(config.siteUrl, "connected");
    await writeLinkedInConnection(response, request, connection, config);
    clearCookie(response, request, LINKEDIN_STATE_COOKIE);
    return response;
  } catch (err) {
    console.error("LinkedIn OAuth callback failed:", err instanceof Error ? err.message : "unknown error");
    const response = accountsRedirect(
      config.siteUrl, "error",
      err instanceof Error ? err.message : undefined,
    );
    clearCookie(response, request, LINKEDIN_STATE_COOKIE);
    return response;
  }
}
