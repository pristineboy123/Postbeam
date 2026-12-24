
import type { NextRequest, NextResponse } from "next/server";
import {
  cleanEnv, clearCookie, cookieOptions, PlatformApiError,
  sealPayload, siteUrlFor, unsealPayload,
} from "./oauthShared";
import { chooseTikTokChunkBytes, planTikTokChunks } from "../tiktokChunks";
import { validateTikTokOptions, type TikTokPostOptions } from "../tiktokOptions";

export { clearCookie, cookieOptions, PlatformApiError };
export const TIKTOK_STATE_COOKIE = "postbeam_tiktok_oauth_state";
export const TIKTOK_CONNECTION_COOKIE = "postbeam_tiktok_connection";
const SEAL_LABEL = "postbeam-tiktok-cookie-v1";
const AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
const REVOKE_URL = "https://open.tiktokapis.com/v2/oauth/revoke/";
const USER_INFO_URL = "https://open.tiktokapis.com/v2/user/info/";

export const TIKTOK_SCOPES = ["user.info.basic", "user.info.stats", "video.publish", "video.upload"];

export interface TikTokConfig {
  clientKey: string; clientSecret: string; siteUrl: string;
  redirectUri: string; configured: boolean; missing: string[];
}

export interface TikTokUser {
  openId: string;
  displayName: string;
  avatarUrl: string | null;
  followerCount: number | null;
  videoCount: number | null;
}

export interface TikTokConnection {
  user: TikTokUser;
  connectedAt: string;
  accessToken: string;
  refreshToken: string | null;
  accessTokenExpiresAt: number;
  scope: string;
  /** Hash of the TikTok client key that issued this token. Tokens issued
   * under Sandbox (or any previous client) must not be reused after the
   * Production key swap — TikTok still treats them as unaudited. */
  clientKeyFingerprint?: string;
}

export async function tiktokClientKeyFingerprint(clientKey: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(`postbeam-tiktok-client:${clientKey}`));
  return Array.from(new Uint8Array(digest).slice(0, 12))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function isTikTokConnectionCurrent(
  config: TikTokConfig, connection: TikTokConnection,
): Promise<boolean> {
  if (!connection.clientKeyFingerprint) return false;
  return connection.clientKeyFingerprint ===
    (await tiktokClientKeyFingerprint(config.clientKey));
}

export const TIKTOK_RECONNECT_MESSAGE =
  "Your TikTok connection was made with an older Postbeam TikTok setup. Open Accounts, disconnect TikTok, then connect it again so TikTok issues a fresh connection. Note: public TikTok posting also requires TikTok's separate Content Posting API audit — until that passes, TikTok only allows private (Only me) posts to private accounts.";


export interface PublicTikTokConnection {
  connected: true;
  connectedAt: string;
  user: TikTokUser;
}

export function getTikTokConfig(request: NextRequest): TikTokConfig {
  const clientKey = cleanEnv(process.env.TIKTOK_CLIENT_KEY);
  const clientSecret = cleanEnv(process.env.TIKTOK_CLIENT_SECRET);
  const siteUrl = siteUrlFor(request);
  const missing: string[] = [];
  if (!clientKey) missing.push("TIKTOK_CLIENT_KEY");
  if (!clientSecret) missing.push("TIKTOK_CLIENT_SECRET");
  return {
    clientKey, clientSecret, siteUrl,
    redirectUri: `${siteUrl}/api/auth/tiktok/callback`,
    configured: missing.length === 0, missing,
  };
}

export function buildTikTokAuthorizationUrl(
  config: TikTokConfig,
  state: string,
  options: { forceLogin?: boolean } = {},
): string {
  const params = new URLSearchParams({
    client_key: config.clientKey,
    response_type: "code",
    scope: TIKTOK_SCOPES.join(","),
    redirect_uri: config.redirectUri,
    state,
  });
  // Only force TikTok's full login page when switching/reconnecting an
  // account. On a first connect, disable_auto_auth=1 makes TikTok serve
  // its heavy login page even for a valid session, which can hang/blank
  // on mobile browsers; without it TikTok skips straight to consent.
  if (options.forceLogin) params.set("disable_auto_auth", "1");
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

interface TikTokTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  open_id?: string;
  error?: string;
  error_description?: string;
}

async function postTokenForm(body: URLSearchParams): Promise<TikTokTokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body, cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as TikTokTokenResponse;
  if (!res.ok || !data.access_token) {
    throw new PlatformApiError(
      "TikTok could not complete the connection. Check the client key, secret and redirect URI, then try again.",
      res.status === 400 || res.status === 401 ? 401 : 502,
      data.error || "tiktok_token_error",
    );
  }
  return data;
}

export async function exchangeTikTokCode(
  config: TikTokConfig, code: string,
): Promise<TikTokTokenResponse> {
  return postTokenForm(new URLSearchParams({
    client_key: config.clientKey,
    client_secret: config.clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: config.redirectUri,
  }));
}

export async function refreshTikTokConnection(
  config: TikTokConfig, connection: TikTokConnection,
): Promise<TikTokConnection> {
  if (!connection.refreshToken) {
    throw new PlatformApiError(
      "Your TikTok connection has expired. Please reconnect it.",
      401, "tiktok_reconnect_required",
    );
  }
  const token = await postTokenForm(new URLSearchParams({
    client_key: config.clientKey,
    client_secret: config.clientSecret,
    grant_type: "refresh_token",
    refresh_token: connection.refreshToken,
  }));
  return {
    ...connection,
    accessToken: token.access_token as string,
    refreshToken: token.refresh_token || connection.refreshToken,
    accessTokenExpiresAt: Date.now() + (token.expires_in ?? 86400) * 1000,
    scope: token.scope || connection.scope,
  };
}

export async function ensureFreshTikTokConnection(
  config: TikTokConfig, connection: TikTokConnection, force = false,
): Promise<{ connection: TikTokConnection; changed: boolean }> {
  if (!force && connection.accessTokenExpiresAt > Date.now() + 60_000) {
    return { connection, changed: false };
  }
  return { connection: await refreshTikTokConnection(config, connection), changed: true };
}

export async function fetchTikTokUser(accessToken: string): Promise<TikTokUser> {
  const fields =
    "open_id,display_name,avatar_url,follower_count,following_count,likes_count,video_count";
  const res = await fetch(`${USER_INFO_URL}?fields=${fields}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as {
    data?: { user?: {
      open_id?: string; display_name?: string; avatar_url?: string;
      follower_count?: number; following_count?: number; likes_count?: number; video_count?: number;
    } };
    error?: { code?: string; message?: string };
  };
  const user = data.data?.user;
  if (!res.ok || !user?.open_id) {
    throw new PlatformApiError(
      res.status === 401
        ? "Your TikTok connection has expired. Please reconnect it."
        : "Postbeam connected to TikTok but could not read your profile.",
      res.status === 401 ? 401 : 502,
      "tiktok_user_error",
    );
  }
  return {
    openId: user.open_id,
    displayName: user.display_name?.trim() || "TikTok account",
    avatarUrl: user.avatar_url ?? null,
    followerCount: typeof user.follower_count === "number" ? user.follower_count : null,
    videoCount: typeof user.video_count === "number" ? user.video_count : null,
  };
}

export async function readTikTokConnection(
  request: NextRequest, config: TikTokConfig,
): Promise<TikTokConnection | null> {
  const sealed = request.cookies.get(TIKTOK_CONNECTION_COOKIE)?.value;
  if (!sealed) return null;
  const parsed = await unsealPayload<TikTokConnection>(SEAL_LABEL, config.clientSecret, sealed);
  if (!parsed?.user?.openId || !parsed.accessToken) return null;
  return parsed;
}

export async function writeTikTokConnection(
  response: NextResponse, request: NextRequest,
  connection: TikTokConnection, config: TikTokConfig,
) {
  response.cookies.set(
    TIKTOK_CONNECTION_COOKIE,
    await sealPayload(SEAL_LABEL, config.clientSecret, connection),
    cookieOptions(request, 60 * 60 * 24 * 30),
  );
}

export function publicTikTokConnection(c: TikTokConnection): PublicTikTokConnection {
  return { connected: true, connectedAt: c.connectedAt, user: c.user };
}

export async function revokeTikTokConnection(
  config: TikTokConfig, c: TikTokConnection,
): Promise<void> {
  await fetch(REVOKE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: config.clientKey,
      client_secret: config.clientSecret,
      access_token: c.accessToken,
    }),
    cache: "no-store",
  }).catch(() => undefined);
}

export const TIKTOK_UPLOAD_COOKIE = "postbeam_tiktok_upload";
const CREATOR_INFO_URL = "https://open.tiktokapis.com/v2/post/publish/creator_info/query/";
const PUBLISH_INIT_URL = "https://open.tiktokapis.com/v2/post/publish/video/init/";
const PUBLISH_STATUS_URL = "https://open.tiktokapis.com/v2/post/publish/status/fetch/";
export const TIKTOK_CHUNK_BYTES = 10 * 1024 * 1024;

export interface TikTokUploadSession { uploadUrl: string; publishId: string; fileSize: number; chunkBytes: number; totalChunks: number; }

async function tiktokPost(url: string, accessToken: string, body?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json; charset=UTF-8" },
    body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { data?: Record<string, unknown>; error?: { code?: string; message?: string } };
  if (!res.ok || (data.error?.code && data.error.code !== "ok")) {
    const code = data.error?.code || "tiktok_publish_error";
    const friendly =
      code === "unaudited_client_can_only_post_to_private_accounts"
        ? "TikTok has approved the Postbeam app, but public posting needs TikTok's separate Content Posting API audit, which has not passed yet. Until it does, TikTok only allows private (Only me) posts, and the TikTok account itself must be set to Private while posting. Workaround: set your TikTok account to Private (Settings > Privacy), post again, then switch back to Public and change the video to public in TikTok. Reconnecting will not lift this — only the audit does."
        : code === "privacy_level_option_mismatch"
          ? "TikTok rejected the privacy level for this account. Reconnect TikTok and try again."
          : code === "reached_active_user_cap"
            ? "TikTok's daily posting cap for this connection is reached. Reconnect TikTok in Accounts (disconnect, then connect) and try again tomorrow."
            : data.error?.message || "TikTok rejected the post. Please try again.";
    throw new PlatformApiError(friendly, res.status === 401 ? 401 : 502, code);
  }
  return data.data ?? {};
}

export interface TikTokCreatorInfo {
  nickname: string;
  avatarUrl: string | null;
  privacyLevelOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxVideoPostDurationSec: number | null;
}

/** Query Creator Info — required before every Direct Post (audit rules). */
export async function fetchTikTokCreatorInfo(accessToken: string): Promise<TikTokCreatorInfo> {
  const creator = await tiktokPost(CREATOR_INFO_URL, accessToken) as {
    creator_nickname?: string;
    creator_avatar_url?: string;
    privacy_level_options?: string[];
    comment_disabled?: boolean; duet_disabled?: boolean; stitch_disabled?: boolean;
    max_video_post_duration_sec?: number;
  };
  return {
    nickname: creator.creator_nickname?.trim() || "TikTok account",
    avatarUrl: creator.creator_avatar_url ?? null,
    privacyLevelOptions: creator.privacy_level_options ?? ["SELF_ONLY"],
    commentDisabled: creator.comment_disabled ?? false,
    duetDisabled: creator.duet_disabled ?? false,
    stitchDisabled: creator.stitch_disabled ?? false,
    maxVideoPostDurationSec: creator.max_video_post_duration_sec ?? null,
  };
}

export async function initTikTokDirectPost(
  accessToken: string, title: string, fileSize: number,
  options?: TikTokPostOptions | null,
): Promise<TikTokUploadSession> {
  const creator = await fetchTikTokCreatorInfo(accessToken);
  let privacy: string;
  let disableComment: boolean, disableDuet: boolean, disableStitch: boolean;
  let brandContent = false, brandOrganic = false;
  if (options) {
    // Creator chose on the posting screen (Content Sharing Guidelines).
    const problem = validateTikTokOptions(options);
    if (problem) throw new PlatformApiError(problem, 400, "tiktok_options_invalid");
    if (!creator.privacyLevelOptions.includes(options.privacyLevel)) {
      throw new PlatformApiError(
        "TikTok does not offer that privacy level for this account. Choose another privacy level and try again.",
        400, "privacy_level_option_mismatch",
      );
    }
    privacy = options.privacyLevel;
    disableComment = creator.commentDisabled || !options.allowComment;
    disableDuet = creator.duetDisabled || !options.allowDuet;
    disableStitch = creator.stitchDisabled || !options.allowStitch;
    brandContent = options.commercialDisclosure && options.brandedContent;
    brandOrganic = options.commercialDisclosure && options.yourBrand;
  } else {
    // Legacy scheduled posts created before the audit posting screen existed.
    const opts = creator.privacyLevelOptions;
    privacy = opts.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : opts.includes("SELF_ONLY") ? "SELF_ONLY" : opts[0];
    disableComment = creator.commentDisabled;
    disableDuet = creator.duetDisabled;
    disableStitch = creator.stitchDisabled;
  }
  const chunkBytes = chooseTikTokChunkBytes(fileSize, TIKTOK_CHUNK_BYTES);
  const totalChunks = planTikTokChunks(fileSize, chunkBytes).length;
  const data = await tiktokPost(PUBLISH_INIT_URL, accessToken, {
    post_info: { title: title.slice(0, 2200), privacy_level: privacy, disable_duet: disableDuet, disable_comment: disableComment, disable_stitch: disableStitch, video_cover_timestamp_ms: 1000, brand_content_toggle: brandContent, brand_organic_toggle: brandOrganic, is_aigc: false },
    source_info: { source: "FILE_UPLOAD", video_size: fileSize, chunk_size: chunkBytes, total_chunk_count: totalChunks },
  }) as { publish_id?: string; upload_url?: string };
  if (!data.publish_id || !data.upload_url) throw new PlatformApiError("TikTok did not start the upload. Please try again.", 502, "tiktok_init_error");
  return { uploadUrl: data.upload_url, publishId: data.publish_id, fileSize, chunkBytes, totalChunks };
}

export async function fetchTikTokPublishStatus(accessToken: string, publishId: string) {
  return tiktokPost(PUBLISH_STATUS_URL, accessToken, { publish_id: publishId }) as Promise<{ status?: string; fail_reason?: string; publicaly_available_post_id?: string[] }>;
}

export async function writeTikTokUploadSession(response: NextResponse, request: NextRequest, session: TikTokUploadSession, config: TikTokConfig) {
  response.cookies.set(TIKTOK_UPLOAD_COOKIE, await sealPayload(SEAL_LABEL, config.clientSecret, session), cookieOptions(request, 60 * 60 * 6));
}
export async function readTikTokUploadSession(request: NextRequest, config: TikTokConfig): Promise<TikTokUploadSession | null> {
  const sealed = request.cookies.get(TIKTOK_UPLOAD_COOKIE)?.value;
  if (!sealed) return null;
  const parsed = await unsealPayload<TikTokUploadSession>(SEAL_LABEL, config.clientSecret, sealed);
  return parsed?.uploadUrl && parsed.publishId ? parsed : null;
}
