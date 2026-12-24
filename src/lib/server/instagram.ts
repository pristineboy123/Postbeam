import type { NextRequest, NextResponse } from "next/server";
import {
  cleanEnv, clearCookie, cookieOptions, PlatformApiError,
  sealPayload, siteUrlFor, unsealPayload,
} from "./oauthShared";

export { clearCookie, cookieOptions, PlatformApiError };
export const INSTAGRAM_STATE_COOKIE = "postbeam_instagram_oauth_state";
export const INSTAGRAM_CONNECTION_COOKIE = "postbeam_instagram_connection";
const SEAL_LABEL = "postbeam-instagram-cookie-v1";
const AUTHORIZE_URL = "https://www.instagram.com/oauth/authorize";
const TOKEN_URL = "https://api.instagram.com/oauth/access_token";
const GRAPH = "https://graph.instagram.com";

/** Instagram API with Instagram Login scopes (not Facebook Login scopes). */
export const INSTAGRAM_SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
];

export interface InstagramConfig {
  appId: string; appSecret: string; siteUrl: string;
  redirectUri: string; configured: boolean; missing: string[];
}

export interface InstagramUser {
  id: string;
  username: string | null;
  name: string | null;
  accountType: string | null;
  profilePictureUrl: string | null;
}

export interface InstagramConnection {
  user: InstagramUser;
  connectedAt: string;
  accessToken: string;
  accessTokenExpiresAt: number;
  scope: string;
}

export interface PublicInstagramConnection {
  connected: true;
  connectedAt: string;
  user: InstagramUser;
  instagram: { id: string; username: string | null; pictureUrl: string | null };
}

export function getInstagramConfig(request: NextRequest): InstagramConfig {
  // Instagram Login uses its OWN app id/secret from Meta App Dashboard >
  // Instagram > API setup with Instagram login > Business login settings.
  // These are different from the Facebook (META_APP_*) credentials.
  const appId = cleanEnv(process.env.INSTAGRAM_APP_ID);
  const appSecret = cleanEnv(process.env.INSTAGRAM_APP_SECRET);
  const siteUrl = siteUrlFor(request);
  const missing: string[] = [];
  if (!appId) missing.push("INSTAGRAM_APP_ID");
  if (!appSecret) missing.push("INSTAGRAM_APP_SECRET");
  return {
    appId, appSecret, siteUrl,
    redirectUri: `${siteUrl}/api/auth/instagram/callback`,
    configured: missing.length === 0, missing,
  };
}

export function buildInstagramAuthorizationUrl(config: InstagramConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.appId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: INSTAGRAM_SCOPES.join(","),
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

interface IgError { error?: { message?: string; code?: number }; error_message?: string }

async function igFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as T & IgError;
  if (!res.ok || data.error || data.error_message) {
    const expired = res.status === 401 || data.error?.code === 190;
    throw new PlatformApiError(
      expired
        ? "Your Instagram connection has expired. Please reconnect it."
        : "Instagram could not complete the connection. Check the Instagram app ID, secret and redirect URI, then try again.",
      expired ? 401 : 502,
      "instagram_api_error",
    );
  }
  return data;
}

/** Exchange code -> short-lived (1h) -> long-lived (60d) Instagram token. */
export async function exchangeInstagramCode(
  config: InstagramConfig, code: string,
): Promise<{ accessToken: string; expiresAt: number; userId: string | null; scope: string }> {
  const short = await igFetch<{
    access_token: string; user_id?: number | string; permissions?: string[];
    data?: Array<{ access_token: string; user_id?: number | string; permissions?: string[] }>;
  }>(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.appId,
      client_secret: config.appSecret,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri,
      code: code.replace(/#_$/, ""),
    }),
  });
  const entry = short.data?.[0] ?? short;
  if (!entry.access_token) {
    throw new PlatformApiError(
      "Instagram rejected the connection. Check the Instagram app ID, secret and redirect URI, then try again.",
      401, "instagram_token_error",
    );
  }
  const scope = (entry.permissions ?? INSTAGRAM_SCOPES).join(",");
  try {
    const longParams = new URLSearchParams({
      grant_type: "ig_exchange_token",
      client_secret: config.appSecret,
      access_token: entry.access_token,
    });
    const long = await igFetch<{ access_token: string; expires_in?: number }>(
      `${GRAPH}/access_token?${longParams}`,
    );
    return {
      accessToken: long.access_token,
      expiresAt: Date.now() + (long.expires_in ?? 60 * 24 * 3600) * 1000,
      userId: entry.user_id != null ? String(entry.user_id) : null,
      scope,
    };
  } catch {
    return {
      accessToken: entry.access_token,
      expiresAt: Date.now() + 3600 * 1000,
      userId: entry.user_id != null ? String(entry.user_id) : null,
      scope,
    };
  }
}

export async function fetchInstagramProfile(accessToken: string): Promise<InstagramUser> {
  const params = new URLSearchParams({
    fields: "user_id,username,name,account_type,profile_picture_url",
    access_token: accessToken,
  });
  const me = await igFetch<{
    user_id?: number | string; id?: string; username?: string; name?: string;
    account_type?: string; profile_picture_url?: string;
  }>(`${GRAPH}/me?${params}`);
  const id = String(me.user_id ?? me.id ?? "");
  if (!id) {
    throw new PlatformApiError(
      "Postbeam connected to Instagram but could not read your profile. Instagram publishing needs a professional (Business or Creator) account.",
      502, "instagram_profile_error",
    );
  }
  return {
    id,
    username: me.username?.trim() || null,
    name: me.name?.trim() || null,
    accountType: me.account_type ?? null,
    profilePictureUrl: me.profile_picture_url ?? null,
  };
}

export async function readInstagramConnection(
  request: NextRequest, config: InstagramConfig,
): Promise<InstagramConnection | null> {
  const sealed = request.cookies.get(INSTAGRAM_CONNECTION_COOKIE)?.value;
  if (!sealed) return null;
  const parsed = await unsealPayload<InstagramConnection>(SEAL_LABEL, config.appSecret, sealed);
  if (!parsed?.user?.id || !parsed.accessToken) return null;
  return parsed;
}

export async function writeInstagramConnection(
  response: NextResponse, request: NextRequest,
  connection: InstagramConnection, config: InstagramConfig,
) {
  response.cookies.set(
    INSTAGRAM_CONNECTION_COOKIE,
    await sealPayload(SEAL_LABEL, config.appSecret, connection),
    cookieOptions(request, 60 * 60 * 24 * 60),
  );
}

export function publicInstagramConnection(c: InstagramConnection): PublicInstagramConnection {
  return {
    connected: true,
    connectedAt: c.connectedAt,
    user: c.user,
    instagram: {
      id: c.user.id,
      username: c.user.username,
      pictureUrl: c.user.profilePictureUrl,
    },
  };
}
