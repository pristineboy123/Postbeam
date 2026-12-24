import type { NextRequest, NextResponse } from "next/server";
import {
  cleanEnv, clearCookie, cookieOptions, PlatformApiError,
  sealPayload, siteUrlFor, unsealPayload,
} from "./oauthShared";

export { clearCookie, cookieOptions, PlatformApiError };
export const INSTAGRAM_STATE_COOKIE = "postbeam_instagram_oauth_state";
export const INSTAGRAM_CONNECTION_COOKIE = "postbeam_instagram_connection";
const SEAL_LABEL = "postbeam-instagram-cookie-v1";
const DIALOG = "https://www.facebook.com/v21.0/dialog/oauth";
const GRAPH = "https://graph.facebook.com/v21.0";

/**
 * Meta Unified Login (2026): Instagram Login is not available for newer
 * apps. Instagram connects through a Facebook Login for Business
 * configuration (config_id) whose template requests these permissions;
 * the configuration, not a scope parameter, fixes what is asked.
 */
export const INSTAGRAM_SCOPES = [
  "instagram_basic",
  "instagram_content_publish",
];

export interface InstagramConfig {
  appId: string; appSecret: string; configId: string; siteUrl: string;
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
  /** Business Integration System User access token (SUAT). */
  accessToken: string;
  /** 0 = never expires (Unified Login configuration set to Never). */
  accessTokenExpiresAt: number;
  scope: string;
  clientBusinessId?: string | null;
  tokenType?: "system_user";
}

export interface PublicInstagramConnection {
  connected: true;
  connectedAt: string;
  user: InstagramUser;
  instagram: { id: string; username: string | null; pictureUrl: string | null };
}

export function getInstagramConfig(request: NextRequest): InstagramConfig {
  // Unified Login reuses the Meta app id/secret. The only extra value is
  // the Facebook Login for Business configuration ID created under
  // Instagram > API setup with Unified login. config_id is not a secret.
  const appId = cleanEnv(process.env.META_APP_ID);
  const appSecret = cleanEnv(process.env.META_APP_SECRET);
  const configId =
    cleanEnv(process.env.META_INSTAGRAM_CONFIG_ID) ||
    cleanEnv(process.env.META_LOGIN_CONFIG_ID);
  const siteUrl = siteUrlFor(request);
  const missing: string[] = [];
  if (!appId) missing.push("META_APP_ID");
  if (!appSecret) missing.push("META_APP_SECRET");
  if (!configId) missing.push("META_INSTAGRAM_CONFIG_ID");
  return {
    appId, appSecret, configId, siteUrl,
    redirectUri: `${siteUrl}/api/auth/meta/callback`,
    configured: missing.length === 0, missing,
  };
}

export function buildInstagramAuthorizationUrl(config: InstagramConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.appId,
    config_id: config.configId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    prompt: "login",
    state,
  });
  return `${DIALOG}?${params.toString()}`;
}

interface GraphError { error?: { message?: string; code?: number; error_subcode?: number; type?: string } }

function metaDetail(data: GraphError): string {
  const e = data.error;
  if (!e) return "";
  const msg = (e.message ?? "").replace(/access_token=[^&\s]+/gi, "access_token=[redacted]").slice(0, 240);
  const bits = [e.code ? `code ${e.code}` : "", e.error_subcode ? `subcode ${e.error_subcode}` : "", msg].filter(Boolean);
  return bits.length ? ` Meta said: ${bits.join(" — ")}` : "";
}

async function graphGet<T>(path: string, accessToken: string): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const url = accessToken
    ? `${GRAPH}${path}${sep}access_token=${encodeURIComponent(accessToken)}`
    : `${GRAPH}${path}`;
  const res = await fetch(url, { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || data.error) {
    const expired = res.status === 401 || data.error?.code === 190;
    throw new PlatformApiError(
      expired
        ? "Your Instagram connection has expired or was revoked. Please reconnect it."
        : `Meta could not complete the Instagram connection.${metaDetail(data)}`,
      expired ? 401 : 502,
      "instagram_api_error",
    );
  }
  return data;
}

/**
 * Exchange the Unified Login code for a Business Integration System User
 * access token. Per Meta docs this uses the Meta app id/secret (not any
 * Instagram app credentials) and the token does not expire when the
 * configuration expiration is Never.
 */
export async function exchangeInstagramCode(
  config: InstagramConfig, code: string,
): Promise<{ accessToken: string; expiresAt: number; scope: string }> {
  const params = new URLSearchParams({
    client_id: config.appId,
    client_secret: config.appSecret,
    redirect_uri: config.redirectUri,
    code,
  });
  const data = await graphGet<{ access_token?: string; expires_in?: number }>(
    `/oauth/access_token?${params}`, "",
  ).catch((err) => {
    throw new PlatformApiError(
      err instanceof Error ? err.message : "Meta rejected the Instagram connection.",
      401, "instagram_token_error",
    );
  });
  if (!data.access_token) {
    throw new PlatformApiError(
      "Meta rejected the Instagram connection. Check the Unified Login configuration and redirect URI, then try again.",
      401, "instagram_token_error",
    );
  }
  return {
    accessToken: data.access_token,
    expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : 0,
    scope: INSTAGRAM_SCOPES.join(","),
  };
}

/**
 * With a system-user token /me is the business integration system user,
 * not the Instagram account. The shared Instagram account comes from
 * /me/assigned_instagram_accounts; client_business_id is stored with the
 * token for Meta's token-management API.
 */
export async function fetchInstagramProfile(accessToken: string): Promise<{
  user: InstagramUser; clientBusinessId: string | null;
}> {
  const me = await graphGet<{ id?: string; client_business_id?: string }>(
    "/me?fields=client_business_id", accessToken,
  ).catch(() => ({}) as { id?: string; client_business_id?: string });
  type Assigned = { data?: Array<{ id: string; username?: string; name?: string; profile_picture_url?: string }> };
  let assigned: Assigned;
  try {
    assigned = await graphGet<Assigned>(
      "/me/assigned_instagram_accounts?fields=id,username,name,profile_picture_url",
      accessToken,
    );
  } catch {
    assigned = await graphGet<Assigned>(
      "/me/assigned_instagram_accounts?fields=id,username,name",
      accessToken,
    );
  }
  const account = assigned.data?.[0];
  if (!account?.id) {
    throw new PlatformApiError(
      "Meta connected, but no Instagram account was shared with Postbeam. Reconnect and select your Instagram professional (Business or Creator) account in the Meta login flow.",
      502, "instagram_no_account",
    );
  }
  return {
    user: {
      id: account.id,
      username: account.username?.trim() || null,
      name: account.name?.trim() || null,
      accountType: null,
      profilePictureUrl: account.profile_picture_url ?? null,
    },
    clientBusinessId: me.client_business_id ?? null,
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
