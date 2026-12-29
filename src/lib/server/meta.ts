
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

// Facebook Page connection: Facebook Login + Graph API. Instagram
// connects separately through Meta Unified Login (a Facebook Login for
// Business configuration, src/lib/server/instagram.ts), sharing this
// callback but distinguished by the OAuth state suffix.
export const META_SCOPES = [
  "public_profile",
  "pages_show_list",
  "pages_manage_posts",
  "pages_read_engagement",
  "business_management",
];
export type MetaPlatform = "facebook" | "instagram";
export const META_PLATFORM_SCOPES: Record<MetaPlatform, string[]> = {
  facebook: ["public_profile", "pages_show_list", "pages_manage_posts", "pages_read_engagement", "business_management"],
  // Unified Login configuration permissions (fixed by config_id, not sent
  // as a scope parameter).
  instagram: ["instagram_basic", "instagram_content_publish"],
};

export interface MetaConfig {
  appId: string; appSecret: string; configId: string; siteUrl: string;
  redirectUri: string; configured: boolean; missing: string[];
}

export interface MetaPage {
  id: string; name: string; pictureUrl: string | null;
  followerCount: number | null;
  videoCount: number | null;
  instagram: { id: string; username: string | null; pictureUrl: string | null } | null;
  accessToken: string;
}

export interface MetaConnection {
  user: { id: string; name: string; pictureUrl: string | null };
  pages: MetaPage[];
  connectedAt: string;
  userAccessToken: string;
  accessTokenExpiresAt: number;
  scope: string;
  platforms?: { facebook: boolean; instagram: boolean };
  selectedPageId?: string | null;
}

export interface PublicMetaConnection {
  connected: true;
  connectedAt: string;
  user: MetaConnection["user"];
  pages: Array<Omit<MetaPage, "accessToken">>;
  instagram: { id: string; username: string | null; pictureUrl: string | null } | null;
  hasPage: boolean;
  needsPage: boolean;
  selectedPageId: string | null;
  selectedPage: Omit<MetaPage, "accessToken"> | null;
  needsPageSelection: boolean;
  platforms: { facebook: boolean; instagram: boolean };
}

export function getMetaConfig(request: NextRequest): MetaConfig {
  const appId = cleanEnv(process.env.META_APP_ID);
  const appSecret = cleanEnv(process.env.META_APP_SECRET);
  // Facebook Login for Business configuration "Postbeam Web" (config_id
  // is not a secret). Env override wins; default is the known config.
  const configId =
    cleanEnv(process.env.META_FACEBOOK_CONFIG_ID) || "1040576768452800";
  const siteUrl = siteUrlFor(request);
  const missing: string[] = [];
  if (!appId) missing.push("META_APP_ID");
  if (!appSecret) missing.push("META_APP_SECRET");
  return {
    appId, appSecret, configId, siteUrl,
    redirectUri: `${siteUrl}/api/auth/meta/callback`,
    configured: missing.length === 0, missing,
  };
}

export function buildMetaAuthorizationUrl(config: MetaConfig, state: string, platform: MetaPlatform = "facebook"): string {
  // Facebook Login for Business: config_id fixes permissions/assets
  // (pages_show_list, pages_manage_posts, pages_read_engagement);
  // sending scope alongside config_id breaks the dialog.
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
      followers_count?: number; fan_count?: number;
      picture?: { data?: { url?: string } };
      instagram_business_account?: {
        id: string; username?: string; profile_picture_url?: string;
      };
    }>;
  }>(
    "/me/accounts?fields=id,name,access_token,followers_count,fan_count,picture.type(large),instagram_business_account{id,username,profile_picture_url}&limit=50",
    accessToken,
  );
  // Merge both sources: /me/accounts (user token) and assigned_pages
  // (Business Integration System User token from config_id flow).
  const assigned = await graphGet<typeof accounts>(
    "/me/assigned_pages?fields=id,name,followers_count,fan_count,picture.type(large),instagram_business_account{id,username,profile_picture_url}&limit=50",
    accessToken,
  ).catch(() => ({ data: [] }));
  const byId = new Map<string, NonNullable<typeof accounts.data>[number]>();
  for (const row of [...(accounts.data ?? []), ...(assigned.data ?? [])]) {
    const prev = byId.get(row.id);
    byId.set(row.id, { ...prev, ...row, access_token: row.access_token ?? prev?.access_token,
      followers_count: row.followers_count ?? prev?.followers_count,
      fan_count: row.fan_count ?? prev?.fan_count,
      picture: row.picture ?? prev?.picture,
      instagram_business_account: row.instagram_business_account ?? prev?.instagram_business_account });
  }
  const pageRows = [...byId.values()];
  for (const row of pageRows) {
    if (!row.access_token) {
      const tok = await graphGet<{ access_token?: string }>(
        `/${row.id}?fields=access_token`, accessToken,
      ).catch(() => ({} as { access_token?: string }));
      row.access_token = tok.access_token;
    }
  }
  // Page video counts: summary total only; a missing permission leaves
  // the count null so the card can say so honestly instead of faking 0.
  const videoCounts = new Map<string, number | null>();
  await Promise.all(pageRows.map(async (row) => {
    const data = await graphGet<{ summary?: { total_count?: number } }>(
      `/${row.id}/videos?summary=true&limit=0`, row.access_token || accessToken,
    ).catch(() => null);
    videoCounts.set(row.id, typeof data?.summary?.total_count === "number" ? data.summary.total_count : null);
  }));
  return {
    user: {
      id: me.id,
      name: me.name?.trim() || "Facebook account",
      pictureUrl: me.picture?.data?.url ?? null,
    },
    pages: pageRows.map((p) => ({
      id: p.id,
      name: p.name?.trim() || "Facebook Page",
      pictureUrl: p.picture?.data?.url ?? null,
      followerCount: typeof p.followers_count === "number" ? p.followers_count : typeof p.fan_count === "number" ? p.fan_count : null,
      videoCount: videoCounts.get(p.id) ?? null,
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

/** Resolve posting Page: explicit selection, else sole Page, else null (user must choose). */
export function selectedMetaPage(c: MetaConnection | null | undefined): MetaPage | null {
  if (!c?.pages?.length) return null;
  if (c.selectedPageId) return c.pages.find((p) => p.id === c.selectedPageId) ?? null;
  return c.pages.length === 1 ? c.pages[0] : null;
}
export function resolveSelectedPageId(c: MetaConnection): string | null {
  return selectedMetaPage(c)?.id ?? null;
}

export function publicMetaConnection(c: MetaConnection): PublicMetaConnection {
  const pages = c.pages.map((page) => ({
    id: page.id, name: page.name, pictureUrl: page.pictureUrl,
    followerCount: page.followerCount ?? null,
    videoCount: page.videoCount ?? null,
    instagram: page.instagram,
  }));
  return {
    connected: true,
    connectedAt: c.connectedAt,
    user: c.user,
    pages,
    instagram: pages.find((p) => p.instagram)?.instagram ?? null,
    hasPage: pages.length > 0,
    needsPage: pages.length === 0,
    selectedPageId: resolveSelectedPageId(c),
    selectedPage: pages.find((p) => p.id === resolveSelectedPageId(c)) ?? null,
    needsPageSelection: pages.length > 1 && !selectedMetaPage(c),
    platforms: c.platforms ?? { facebook: true, instagram: true },
  };
}

export async function revokeMetaConnection(c: MetaConnection): Promise<void> {
  await fetch(
    `${GRAPH}/${encodeURIComponent(c.user.id)}/permissions?access_token=${encodeURIComponent(c.userAccessToken)}`,
    { method: "DELETE", cache: "no-store" },
  ).catch(() => undefined);
}

/** Set a custom thumbnail on a Facebook Page video (/{video-id}/thumbnails). */
export async function setFacebookVideoThumbnail(
  pageAccessToken: string,
  videoId: string,
  image: ArrayBuffer | Uint8Array,
  contentType = "image/jpeg",
): Promise<void> {
  const form = new FormData();
  form.set("access_token", pageAccessToken);
  form.set("is_preferred", "true");
  form.set("source", new Blob([image as BlobPart], { type: contentType }), "thumbnail.jpg");
  const res = await fetch(`${GRAPH}/${videoId}/thumbnails`, {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as {
    success?: boolean; id?: string; error?: { message?: string };
  };
  if (!res.ok || (!data.success && !data.id)) {
    throw new PlatformApiError(
      data.error?.message ?? "Facebook would not accept that thumbnail.",
      502,
      "facebook_thumbnail_error",
    );
  }
}
