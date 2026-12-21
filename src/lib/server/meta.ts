/**
 * meta.ts — SERVER-ONLY Meta (Facebook + Instagram) OAuth.
 *
 * One Facebook Login covers both: the member's Facebook Pages
 * and the Instagram professional account linked to a Page.
 * Never import from a client component. Tokens live only in an
 * encrypted httpOnly cookie; the browser gets display data
 * (names, Page name/id, IG username, picture) — never tokens.
 *
 * Honest limit: until Meta App Review approves the publishing
 * permissions, only people with a role on the Meta app
 * (admins/developers/testers) can connect.
 */

import type { NextRequest, NextResponse } from "next/server";
import {
  cleanEnv, clearCookie, cookieOptions, PlatformApiError,
  sealPayload, siteUrlFor, unsealPayload,
} from "./oauthShared";

export { clearCookie, cookieOptions, PlatformApiError };
export const META_STATE_COOKIE = "postbeam_meta_oauth_state";
export const META_CONNECTION_COOKIE = "postbeam_meta_connection";
const SEAL_LABEL = "postbeam-meta-cookie-v1";
const GRAPH = "https://graph.facebook.com/v21.0";
const DIALOG = "https://www.facebook.com/v21.0/dialog/oauth";

export const META_SCOPES = [
  "public_profile",
  "pages_show_list",
  "pages_manage_posts",
  "pages_read_engagement",
  "instagram_basic",
  "instagram_content_publish",
  "business_management",
];
/** Separate connect flows: Facebook card asks only Facebook
 * permissions; Instagram card only Instagram (+ Page list,
 * which Meta requires to find the linked IG account). */
export type MetaPlatform = "facebook" | "instagram";
export const META_PLATFORM_SCOPES: Record<MetaPlatform, string[]> = {
  facebook: ["public_profile", "pages_show_list", "pages_manage_posts", "pages_read_engagement", "business_management"],
  instagram: ["public_profile", "pages_show_list", "instagram_basic", "instagram_content_publish", "business_management"],
};

export interface MetaConfig {
  appId: string; appSecret: string; siteUrl: string;
  redirectUri: string; configured: boolean; missing: string[];
}

export interface MetaPage {
  id: string; name: string; pictureUrl: string | null;
  instagram: { id: string; username: string | null; pictureUrl: string | null } | null;
  // Page access token: server-side only, never sent to browser.
  accessToken: string;
}

export interface MetaConnection {
  user: { id: string; name: string; pictureUrl: string | null };
  pages: MetaPage[];
  connectedAt: string;
  userAccessToken: string;
  accessTokenExpiresAt: number;
  scope: string;
  /** Which cards the member connected separately. */
  platforms?: { facebook: boolean; instagram: boolean };
}

export interface PublicMetaConnection {
  connected: true;
  connectedAt: string;
  user: MetaConnection["user"];
  pages: Array<Omit<MetaPage, "accessToken">>;
  instagram: { id: string; username: string | null; pictureUrl: string | null } | null;
  platforms: { facebook: boolean; instagram: boolean };
}

export function getMetaConfig(request: NextRequest): MetaConfig {
  const appId = cleanEnv(process.env.META_APP_ID);
  const appSecret = cleanEnv(process.env.META_APP_SECRET);
  const siteUrl = siteUrlFor(request);
  const missing: string[] = [];
  if (!appId) missing.push("META_APP_ID");
  if (!appSecret) missing.push("META_APP_SECRET");
  return {
    appId, appSecret, siteUrl,
    redirectUri: `${siteUrl}/api/auth/meta/callback`,
    configured: missing.length === 0, missing,
  };
}

export function buildMetaAuthorizationUrl(config: MetaConfig, state: string, platform: MetaPlatform = "facebook"): string {
  const params = new URLSearchParams({
    client_id: config.appId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: META_PLATFORM_SCOPES[platform].join(","),
    state,
  });
  return `${DIALOG}?${params.toString()}`;
}

interface GraphError { error?: { message?: string; code?: number } }

async function graphGet<T>(path: string, accessToken: string): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${GRAPH}${path}${sep}access_token=${encodeURIComponent(accessToken)}`, { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || data.error) {
    throw new PlatformApiError(
      res.status === 401 || data.error?.code === 190
        ? "Your Facebook connection has expired. Please reconnect it."
        : "Meta could not complete the connection. Check the app ID, secret and redirect URI, then try again.",
      res.status === 401 || data.error?.code === 190 ? 401 : 502,
      "meta_api_error",
    );
  }
  return data;
}

/** Code -> short-lived user token -> long-lived user token (~60 days). */
export async function exchangeMetaCode(
  config: MetaConfig, code: string,
): Promise<{ accessToken: string; expiresAt: number }> {
  const shortParams = new URLSearchParams({
    client_id: config.appId, client_secret: config.appSecret,
    redirect_uri: config.redirectUri, code,
  });
  const short = await graphGet<{ access_token: string; expires_in?: number }>(
    `/oauth/access_token?${shortParams}`, "",
  ).catch(async () => {
    // graphGet appends access_token; retry shape is handled by Meta
    // ignoring the empty value, so a failure here is a real failure.
    throw new PlatformApiError(
      "Meta rejected the connection. Check the app ID, secret and redirect URI, then try again.",
      401, "meta_token_error",
    );
  });
  const longParams = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: config.appId, client_secret: config.appSecret,
    fb_exchange_token: short.access_token,
  });
  try {
    const long = await graphGet<{ access_token: string; expires_in?: number }>(
      `/oauth/access_token?${longParams}`, "",
    );
    return {
      accessToken: long.access_token,
      expiresAt: Date.now() + (long.expires_in ?? 60 * 24 * 3600) * 1000,
    };
  } catch {
    // Long-lived exchange is best-effort; short token still works.
    return {
      accessToken: short.access_token,
      expiresAt: Date.now() + (short.expires_in ?? 3600) * 1000,
    };
  }
}

export async function fetchMetaProfile(accessToken: string): Promise<{
  user: MetaConnection["user"]; pages: MetaPage[];
}> {
  const me = await graphGet<{
    id: string; name?: string;
    picture?: { data?: { url?: string } };
  }>("/me?fields=id,name,picture.type(large)", accessToken);
  const accounts = await graphGet<{
    data?: Array<{
      id: string; name?: string; access_token?: string;
      picture?: { data?: { url?: string } };
      instagram_business_account?: {
        id: string; username?: string; profile_picture_url?: string;
      };
    }>;
  }>(
    "/me/accounts?fields=id,name,access_token,picture.type(large),instagram_business_account{id,username,profile_picture_url}&limit=50",
    accessToken,
  );
  return {
    user: {
      id: me.id,
      name: me.name?.trim() || "Facebook account",
      pictureUrl: me.picture?.data?.url ?? null,
    },
    pages: (accounts.data ?? []).map((p) => ({
      id: p.id,
      name: p.name?.trim() || "Facebook Page",
      pictureUrl: p.picture?.data?.url ?? null,
      instagram: p.instagram_business_account
        ? {
            id: p.instagram_business_account.id,
            username: p.instagram_business_account.username ?? null,
            pictureUrl: p.instagram_business_account.profile_picture_url ?? null,
          }
        : null,
      accessToken: p.access_token ?? "",
    })),
  };
}

export async function readMetaConnection(
  request: NextRequest, config: MetaConfig,
): Promise<MetaConnection | null> {
  const sealed = request.cookies.get(META_CONNECTION_COOKIE)?.value;
  if (!sealed) return null;
  const parsed = await unsealPayload<MetaConnection>(SEAL_LABEL, config.appSecret, sealed);
  if (!parsed?.user?.id || !parsed.userAccessToken) return null;
  return parsed;
}

export async function writeMetaConnection(
  response: NextResponse, request: NextRequest,
  connection: MetaConnection, config: MetaConfig,
) {
  response.cookies.set(
    META_CONNECTION_COOKIE,
    await sealPayload(SEAL_LABEL, config.appSecret, connection),
    cookieOptions(request, 60 * 60 * 24 * 60),
  );
}

export function publicMetaConnection(c: MetaConnection): PublicMetaConnection {
  const pages = c.pages.map((page) => ({
    id: page.id, name: page.name, pictureUrl: page.pictureUrl,
    instagram: page.instagram,
  }));
  return {
    connected: true,
    connectedAt: c.connectedAt,
    user: c.user,
    pages,
    instagram: pages.find((p) => p.instagram)?.instagram ?? null,
    platforms: c.platforms ?? { facebook: true, instagram: true },
  };
}

export async function revokeMetaConnection(c: MetaConnection): Promise<void> {
  await fetch(
    `${GRAPH}/${encodeURIComponent(c.user.id)}/permissions?access_token=${encodeURIComponent(c.userAccessToken)}`,
    { method: "DELETE", cache: "no-store" },
  ).catch(() => undefined);
}
