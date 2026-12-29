import type { NextRequest, NextResponse } from "next/server";
import {
  cleanEnv, clearCookie, cookieOptions, PlatformApiError,
  sealPayload, siteUrlFor, unsealPayload,
} from "./oauthShared";
import {
  nextResumeOffset,
  parseMaximumAcceptedOffset,
  remainingBytes,
} from "../instagramUpload";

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
  followerCount: number | null;
  mediaCount: number | null;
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
  instagram: { id: string; username: string | null; pictureUrl: string | null; followerCount: number | null; mediaCount: number | null };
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
  type Assigned = { data?: Array<{ id: string; username?: string; name?: string; profile_picture_url?: string; followers_count?: number; media_count?: number }> };
  let assigned: Assigned;
  try {
    assigned = await graphGet<Assigned>(
      "/me/assigned_instagram_accounts?fields=id,username,name,profile_picture_url,followers_count,media_count",
      accessToken,
    );
  } catch {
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
  }
  const account = assigned.data?.[0];
  if (!account?.id) {
    throw new PlatformApiError(
      "Meta connected, but no Instagram account was shared with Postbeam. Reconnect and select your Instagram professional (Business or Creator) account in the Meta login flow.",
      502, "instagram_no_account",
    );
  }
  // Counts may need a direct node read when the assigned list omits them;
  // a missing permission leaves them null (shown honestly, never faked).
  let followerCount = typeof account.followers_count === "number" ? account.followers_count : null;
  let mediaCount = typeof account.media_count === "number" ? account.media_count : null;
  if (followerCount === null || mediaCount === null) {
    const node = await graphGet<{ followers_count?: number; media_count?: number }>(
      `/${account.id}?fields=followers_count,media_count`, accessToken,
    ).catch(() => ({} as { followers_count?: number; media_count?: number }));
    if (followerCount === null && typeof node.followers_count === "number") followerCount = node.followers_count;
    if (mediaCount === null && typeof node.media_count === "number") mediaCount = node.media_count;
  }
  return {
    user: {
      id: account.id,
      username: account.username?.trim() || null,
      name: account.name?.trim() || null,
      accountType: null,
      profilePictureUrl: account.profile_picture_url ?? null,
      followerCount,
      mediaCount,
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
      followerCount: c.user.followerCount ?? null,
      mediaCount: c.user.mediaCount ?? null,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Instagram Reels publishing — Graph resumable upload (no public URL) */
/* ------------------------------------------------------------------ */

function graphErrorMessage(data: GraphError, fallback: string): string {
  const detail = metaDetail(data).trim();
  // Surface Meta's exact error (message + code/subcode), not a paraphrase.
  return detail ? detail.replace(/^Meta said:\s*/, "") : fallback;
}

async function graphPost<T>(
  path: string,
  params: Record<string, string>,
  fallback: string,
): Promise<T> {
  const res = await fetch(`${GRAPH}${path}`, {
    method: "POST",
    body: new URLSearchParams(params),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || data.error) {
    throw new PlatformApiError(
      graphErrorMessage(data, fallback),
      res.status === 401 || data.error?.code === 190 ? 401 : 502,
      "instagram_publish_error",
    );
  }
  return data;
}

export interface InstagramUploadSession {
  containerId: string;
  uploadUrl: string;
  igUserId: string;
  fileSize: number;
}

/**
 * Step 1: create a Reels media container with a resumable upload session.
 * Meta returns the container id plus the rupload URI the video bytes are
 * PUT to — no publicly hosted video URL is needed.
 */
export async function createInstagramReelsContainer(
  igUserId: string,
  accessToken: string,
  caption: string,
): Promise<{ containerId: string; uploadUrl: string }> {
  const data = await graphPost<{ id?: string; uri?: string; upload_url?: string }>(
    `/${encodeURIComponent(igUserId)}/media`,
    {
      media_type: "REELS",
      upload_type: "resumable",
      caption: caption.slice(0, 2200),
      access_token: accessToken,
    },
    "Instagram could not start the upload.",
  );
  const uploadUrl = data.uri ?? data.upload_url;
  if (!data.id || !uploadUrl) {
    throw new PlatformApiError(
      "Instagram did not return an upload session. Please try again.",
      502,
      "instagram_publish_error",
    );
  }
  return { containerId: data.id, uploadUrl };
}

/**
 * Preferred container: Meta fetches the video itself from a presigned
 * URL and processes asynchronously. The resumable rupload path instead
 * processes DURING the upload request and gives up (~35s observed) on
 * longer/larger Reels with a generic "Request processing failed" even
 * when the file is valid (1080x1920 H.264/AAC) — exactly the failure
 * on a 58s/46MB Reel. video_url has no such synchronous ceiling.
 */
export async function createInstagramReelsContainerFromUrl(
  igUserId: string,
  accessToken: string,
  caption: string,
  videoUrl: string,
): Promise<{ containerId: string }> {
  const data = await graphPost<{ id?: string }>(
    `/${encodeURIComponent(igUserId)}/media`,
    {
      media_type: "REELS",
      video_url: videoUrl,
      caption: caption.slice(0, 2200),
      share_to_feed: "true",
      access_token: accessToken,
    },
    "Instagram could not start the upload.",
  );
  if (!data.id) {
    throw new PlatformApiError(
      "Instagram did not return a media container. Please try again.",
      502,
      "instagram_publish_error",
    );
  }
  return { containerId: data.id };
}

/** Meta rejected the starting offset; carries the offset it accepted. */
export class InstagramOffsetError extends PlatformApiError {
  maximumAcceptedOffset: number | null;
  constructor(message: string, maximumAcceptedOffset: number | null) {
    super(message, 502, "instagram_offset_error");
    this.name = "InstagramOffsetError";
    this.maximumAcceptedOffset = maximumAcceptedOffset;
  }
}

function ruploadTarget(uploadUrl: string): URL {
  let target: URL;
  try { target = new URL(uploadUrl); } catch {
    throw new PlatformApiError("Instagram returned an invalid upload session. Please try again.", 502, "instagram_publish_error");
  }
  if (target.protocol !== "https:" || target.hostname !== "rupload.facebook.com") {
    throw new PlatformApiError("Instagram returned an unexpected upload session. Please try again.", 502, "instagram_publish_error");
  }
  return target;
}

async function assertRuploadOk(res: Response): Promise<void> {
  const text = await res.text().catch(() => "");
  // Meta can answer 200 with a debug_info failure body, so an HTTP-ok
  // status alone never proves the bytes were accepted.
  let success: boolean | undefined;
  let debugMessage = "";
  try {
    const data = JSON.parse(text) as {
      success?: boolean;
      debug_info?: { type?: string; message?: string };
    } & GraphError;
    success = data.success;
    debugMessage = data.debug_info?.message ?? graphErrorMessage(data, "");
  } catch { /* non-JSON body */ }
  if (res.ok && success !== false && !debugMessage) return;
  const detail = debugMessage || text.slice(0, 300);
  const maximumAcceptedOffset = parseMaximumAcceptedOffset(detail);
  const message =
    detail ||
    `Instagram rejected the video upload (${res.status}).`;
  if (res.status === 412 || maximumAcceptedOffset !== null) {
    throw new InstagramOffsetError(message, maximumAcceptedOffset);
  }
  throw new PlatformApiError(
    message,
    res.status === 401 ? 401 : 502,
    "instagram_publish_error",
  );
}

/**
 * Step 2: POST the video bytes to the rupload URI.
 *
 * Meta's protocol is a single POST whose body runs from `offset` to
 * end-of-file — NOT a series of small chunk POSTs. Partial chunk POSTs
 * do not advance Meta's accepted offset, which is exactly the 412
 * "Maximum accepted offset: 0, offset received: 46137344" failure seen
 * after eleven 4MB chunks. So the whole remaining file streams in one
 * request, whatever its size, with an exact Content-Length.
 */
export async function uploadInstagramStream(
  uploadUrl: string,
  accessToken: string,
  offset: number,
  fileSize: number,
  body: ReadableStream<Uint8Array>,
): Promise<void> {
  const target = ruploadTarget(uploadUrl);
  const res = await fetch(target, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${accessToken}`,
      offset: String(offset),
      file_size: String(fileSize),
      "Content-Length": String(remainingBytes(fileSize, offset)),
      "Content-Type": "application/octet-stream",
    },
    body,
    // Node fetch requires duplex for streaming request bodies.
    duplex: "half",
    cache: "no-store",
  } as RequestInit);
  await assertRuploadOk(res);
}

/**
 * Upload from a re-openable source, resuming at Meta's accepted offset
 * whenever it answers 412. `openStream(offset)` must yield the file
 * bytes starting exactly at that offset.
 */
export async function uploadInstagramFromSource(
  uploadUrl: string,
  accessToken: string,
  fileSize: number,
  openStream: (offset: number) => Promise<ReadableStream<Uint8Array>>,
): Promise<void> {
  let offset = 0;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const body = await openStream(offset);
      await uploadInstagramStream(uploadUrl, accessToken, offset, fileSize, body);
      return;
    } catch (e) {
      if (e instanceof InstagramOffsetError) {
        const resume = nextResumeOffset(fileSize, e.maximumAcceptedOffset);
        // Resume only when Meta's offset differs from what we just sent;
        // the same offset again would loop without progress.
        if (resume !== null && resume !== offset) {
          console.error(
            `[instagram] rupload offset corrected ${offset} -> ${resume} of ${fileSize}; resuming`,
          );
          offset = resume;
          continue;
        }
        if (resume === 0 && offset !== 0) {
          offset = 0;
          continue;
        }
      }
      throw e;
    }
  }
  throw new PlatformApiError(
    "Instagram kept rejecting the video upload offset. Please try again.",
    502,
    "instagram_publish_error",
  );
}

/** Step 3: poll the container until Meta finishes processing the Reel. */
export async function waitForInstagramContainer(
  containerId: string,
  accessToken: string,
  tries = 100,
  delayMs = 3000,
): Promise<void> {
  let lastStatus = "";
  for (let i = 0; i < tries; i += 1) {
    if (i > 0) await new Promise((r) => setTimeout(r, delayMs));
    const data = await graphGet<{ status_code?: string; status?: string }>(
      `/${encodeURIComponent(containerId)}?fields=status_code,status`,
      accessToken,
    );
    lastStatus = `${data.status_code ?? "?"}${data.status ? ` / ${data.status}` : ""}`;
    if (data.status_code === "FINISHED" || data.status_code === "PUBLISHED") return;
    if (data.status_code === "ERROR" || data.status_code === "EXPIRED") {
      // Surface Meta's exact status text (it carries the error subcode
      // when Meta provides one) and log the container for diagnosis.
      console.error(`[instagram] container ${containerId} ${lastStatus}`);
      throw new PlatformApiError(
        `Instagram could not process that video (${data.status_code}${data.status ? `: ${data.status}` : ""}). Check the video is MP4/MOV, H.264 + AAC, 9:16, under 15 minutes, then try again.`,
        502,
        "instagram_publish_error",
      );
    }
  }
  console.error(`[instagram] container ${containerId} still ${lastStatus} after polling`);
  throw new PlatformApiError(
    "Instagram is still processing that video — check your Instagram profile shortly, it may appear there.",
    502,
    "instagram_publish_timeout",
  );
}

/** Step 4: publish the finished container; returns media id + permalink. */
export async function publishInstagramContainer(
  igUserId: string,
  accessToken: string,
  containerId: string,
): Promise<{ mediaId: string; permalink: string | null }> {
  const data = await graphPost<{ id?: string }>(
    `/${encodeURIComponent(igUserId)}/media_publish`,
    { creation_id: containerId, access_token: accessToken },
    "Instagram publish failed.",
  );
  if (!data.id) {
    throw new PlatformApiError(
      "Instagram publish failed — Meta returned no media id.",
      502,
      "instagram_publish_error",
    );
  }
  const permalink = await graphGet<{ permalink?: string }>(
    `/${encodeURIComponent(data.id)}?fields=permalink`,
    accessToken,
  ).then((d) => d.permalink ?? null).catch(() => null);
  return { mediaId: data.id, permalink };
}
