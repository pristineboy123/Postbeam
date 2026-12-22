/**
 * youtube.ts — SERVER-ONLY YouTube OAuth + Data API helpers.
 *
 * Never import this file from a client component. It reads the
 * Google client secret from environment variables and handles
 * OAuth tokens. The browser only receives harmless channel
 * display data (title, handle, public counts).
 *
 * Local-preview storage: until Postbeam has member accounts and
 * a database, the encrypted YouTube connection lives in an
 * httpOnly cookie on the member's own browser. JavaScript on
 * the page cannot read it. When accounts/database land, move
 * the same encrypted payload server-side against the member ID.
 */

import type { NextRequest, NextResponse } from "next/server";

export const YOUTUBE_STATE_COOKIE = "postbeam_youtube_oauth_state";
export const YOUTUBE_VERIFIER_COOKIE = "postbeam_youtube_pkce_verifier";
export const YOUTUBE_CONNECTION_COOKIE = "postbeam_youtube_connection";
export const YOUTUBE_UPLOAD_SESSION_COOKIE = "postbeam_youtube_upload_session";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";
const YOUTUBE_UPLOAD_URL =
  "https://www.googleapis.com/upload/youtube/v3/videos";

/**
 * Least-privilege scopes for this step:
 * - youtube.upload: upload videos chosen by the member.
 * - youtube.readonly: read their channel + video statistics.
 * Analytics API scopes can be added later with a reconnect.
 */
export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];

export interface YouTubeConfig {
  clientId: string;
  clientSecret: string;
  siteUrl: string;
  redirectUri: string;
  configured: boolean;
  missing: string[];
}

export interface YouTubeChannel {
  id: string;
  title: string;
  handle: string | null;
  thumbnailUrl: string | null;
  subscriberCount: number | null;
  videoCount: number | null;
  viewCount: number | null;
  uploadsPlaylistId: string | null;
}

export interface YouTubeConnection {
  channel: YouTubeChannel;
  connectedAt: string;
  accessToken: string;
  refreshToken: string | null;
  accessTokenExpiresAt: number;
  scope: string;
}

/** The only connection shape safe to send to the browser. */
export interface PublicYouTubeConnection {
  connected: true;
  connectedAt: string;
  channel: Omit<YouTubeChannel, "uploadsPlaylistId">;
}

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface YouTubeChannelResponse {
  items?: Array<{
    id: string;
    snippet?: {
      title?: string;
      customUrl?: string;
      thumbnails?: {
        default?: { url?: string };
        medium?: { url?: string };
        high?: { url?: string };
      };
    };
    statistics?: {
      subscriberCount?: string;
      hiddenSubscriberCount?: boolean;
      videoCount?: string;
      viewCount?: string;
    };
    contentDetails?: {
      relatedPlaylists?: { uploads?: string };
    };
  }>;
  error?: { message?: string };
}

export class YouTubeApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = "youtube_api_error") {
    super(
      /exceeded the number of videos they may upload/i.test(message)
        ? "YouTube says this channel has hit its upload limit for now. This is a YouTube limit on the channel, not a Postbeam limit — admin or not. Wait a few hours (limits reset daily) or upload directly on youtube.com, then try Postbeam again."
        : message,
    );
    this.name = "YouTubeApiError";
    this.status = status;
    this.code = code;
  }
}

function cleanEnv(value: string | undefined): string {
  return value?.trim().replace(/^["']|["']$/g, "") ?? "";
}

function normalizeSiteUrl(value: string): string {
  const clean = value.replace(/\/+$/, "");
  if (!clean) return "";
  return /^https?:\/\//.test(clean) ? clean : `https://${clean}`;
}

export function getYouTubeConfig(request: NextRequest): YouTubeConfig {
  const clientId = cleanEnv(process.env.YOUTUBE_CLIENT_ID);
  const clientSecret = cleanEnv(process.env.YOUTUBE_CLIENT_SECRET);
  const configuredSiteUrl = normalizeSiteUrl(
    cleanEnv(process.env.NEXT_PUBLIC_SITE_URL),
  );
  const siteUrl = configuredSiteUrl || request.nextUrl.origin;
  const missing: string[] = [];
  if (!clientId) missing.push("YOUTUBE_CLIENT_ID");
  if (!clientSecret) missing.push("YOUTUBE_CLIENT_SECRET");

  return {
    clientId,
    clientSecret,
    siteUrl,
    redirectUri: `${siteUrl}/api/auth/youtube/callback`,
    configured: missing.length === 0,
    missing,
  };
}

export function requireYouTubeConfig(request: NextRequest): YouTubeConfig {
  const config = getYouTubeConfig(request);
  if (!config.configured) {
    throw new YouTubeApiError(
      "YouTube is not configured yet. Add the Google keys to .env.local, then restart Postbeam.",
      503,
      "youtube_not_configured",
    );
  }
  return config;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(value.length / 4) * 4,
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomUrlSafe(bytes = 32): string {
  return base64UrlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return base64UrlEncode(new Uint8Array(digest));
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

export function cookieOptions(request: NextRequest, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge,
  };
}

export function clearCookie(
  response: NextResponse,
  request: NextRequest,
  name: string,
) {
  response.cookies.set(name, "", cookieOptions(request, 0));
}

async function encryptionKey(config: YouTubeConfig): Promise<CryptoKey> {
  // POSTBEAM_TOKEN_SECRET is the production key. Falling back to
  // the Google client secret keeps localhost setup to the two
  // keys Pristine already created; rotating that secret simply
  // means reconnecting YouTube once.
  const material =
    cleanEnv(process.env.POSTBEAM_TOKEN_SECRET) || config.clientSecret;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`postbeam-youtube-cookie-v1:${material}`),
  );
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function sealPayload(
  payload: unknown,
  config: YouTubeConfig,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(config),
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  return `v1.${base64UrlEncode(iv)}.${base64UrlEncode(new Uint8Array(ciphertext))}`;
}

export async function unsealPayload<T>(
  sealed: string,
  config: YouTubeConfig,
): Promise<T | null> {
  try {
    const [version, ivPart, ciphertextPart] = sealed.split(".");
    if (version !== "v1" || !ivPart || !ciphertextPart) return null;
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64UrlDecode(ivPart) },
      await encryptionKey(config),
      base64UrlDecode(ciphertextPart),
    );
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  } catch {
    return null;
  }
}

export async function sealConnection(
  connection: YouTubeConnection,
  config: YouTubeConfig,
): Promise<string> {
  return sealPayload(connection, config);
}

export async function unsealConnection(
  sealed: string,
  config: YouTubeConfig,
): Promise<YouTubeConnection | null> {
  const parsed = await unsealPayload<YouTubeConnection>(sealed, config);
  if (!parsed?.channel?.id || !parsed.accessToken) return null;
  return parsed;
}

/**
 * One in-progress resumable upload. The Google session URI is a
 * bearer capability, so it stays server-side in an encrypted
 * httpOnly cookie — the browser only sends 8 MB chunks to
 * Postbeam, which forwards them. That keeps 2 GB uploads from
 * ever loading into server memory or hitting body-size limits.
 */
export interface YouTubeUploadSession {
  sessionUrl: string;
  totalBytes: number;
  fileType: string;
  privacyStatus: "private" | "unlisted" | "public";
  startedAt: string;
}

export async function readUploadSession(
  request: NextRequest,
  config: YouTubeConfig,
): Promise<YouTubeUploadSession | null> {
  const sealed = request.cookies.get(YOUTUBE_UPLOAD_SESSION_COOKIE)?.value;
  if (!sealed) return null;
  const parsed = await unsealPayload<YouTubeUploadSession>(sealed, config);
  if (!parsed?.sessionUrl || !parsed.totalBytes) return null;
  return parsed;
}

export async function writeUploadSession(
  response: NextResponse,
  request: NextRequest,
  session: YouTubeUploadSession,
  config: YouTubeConfig,
) {
  response.cookies.set(
    YOUTUBE_UPLOAD_SESSION_COOKIE,
    await sealPayload(session, config),
    // Google resumable sessions expire; a day is plenty for 2 GB.
    cookieOptions(request, 60 * 60 * 24),
  );
}

export async function readConnection(
  request: NextRequest,
  config: YouTubeConfig,
): Promise<YouTubeConnection | null> {
  const sealed = request.cookies.get(YOUTUBE_CONNECTION_COOKIE)?.value;
  if (!sealed) return null;
  return unsealConnection(sealed, config);
}

export async function writeConnection(
  response: NextResponse,
  request: NextRequest,
  connection: YouTubeConnection,
  config: YouTubeConfig,
) {
  response.cookies.set(
    YOUTUBE_CONNECTION_COOKIE,
    await sealConnection(connection, config),
    // Refresh tokens in Google "Testing" mode can expire after
    // 7 days; the status route will ask for a reconnect then.
    cookieOptions(request, 60 * 60 * 24 * 30),
  );
}

export function publicConnection(
  connection: YouTubeConnection,
): PublicYouTubeConnection {
  const channel = { ...connection.channel };
  delete (channel as Partial<YouTubeChannel>).uploadsPlaylistId;
  return {
    connected: true,
    connectedAt: connection.connectedAt,
    channel,
  };
}

export function buildAuthorizationUrl(
  config: YouTubeConfig,
  state: string,
  codeChallenge: string,
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: YOUTUBE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function postTokenForm(
  body: URLSearchParams,
): Promise<GoogleTokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as GoogleTokenResponse;
  if (!response.ok || !data.access_token) {
    throw new YouTubeApiError(
      data.error === "invalid_grant"
        ? "Google rejected the connection. Please connect YouTube again."
        : "Google could not complete the YouTube connection. Check the client ID, secret and redirect URI, then try again.",
      response.status === 400 || response.status === 401 ? 401 : 502,
      data.error || "google_token_error",
    );
  }
  return data;
}

export async function exchangeAuthorizationCode(
  config: YouTubeConfig,
  code: string,
  codeVerifier: string,
): Promise<GoogleTokenResponse> {
  return postTokenForm(
    new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
      code_verifier: codeVerifier,
    }),
  );
}

async function refreshAccessToken(
  config: YouTubeConfig,
  connection: YouTubeConnection,
): Promise<YouTubeConnection> {
  if (!connection.refreshToken) {
    throw new YouTubeApiError(
      "Your YouTube connection has expired. Please reconnect it.",
      401,
      "youtube_reconnect_required",
    );
  }
  const token = await postTokenForm(
    new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: connection.refreshToken,
      grant_type: "refresh_token",
    }),
  );
  return {
    ...connection,
    accessToken: token.access_token as string,
    refreshToken: token.refresh_token || connection.refreshToken,
    accessTokenExpiresAt: Date.now() + (token.expires_in ?? 3600) * 1000,
    scope: token.scope || connection.scope,
  };
}

/**
 * Return a connection with a usable access token, refreshing it
 * when it is expired or about to expire. `changed` tells the
 * route to write the encrypted cookie again.
 */
export async function ensureFreshConnection(
  config: YouTubeConfig,
  connection: YouTubeConnection,
  forceRefresh = false,
): Promise<{ connection: YouTubeConnection; changed: boolean }> {
  if (!forceRefresh && connection.accessTokenExpiresAt > Date.now() + 60_000) {
    return { connection, changed: false };
  }
  return {
    connection: await refreshAccessToken(config, connection),
    changed: true,
  };
}

function numberOrNull(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function fetchOwnChannel(
  accessToken: string,
): Promise<YouTubeChannel> {
  const params = new URLSearchParams({
    part: "snippet,statistics,contentDetails",
    mine: "true",
  });
  const response = await fetch(`${YOUTUBE_API_BASE}/channels?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as YouTubeChannelResponse;
  const item = data.items?.[0];
  if (!response.ok || !item) {
    throw new YouTubeApiError(
      response.status === 401
        ? "Your YouTube connection has expired. Please reconnect it."
        : "Postbeam connected to Google but could not find a YouTube channel on that account.",
      response.status === 401 ? 401 : 502,
      "youtube_channel_not_found",
    );
  }
  const customUrl = item.snippet?.customUrl?.trim();
  return {
    id: item.id,
    title: item.snippet?.title?.trim() || "YouTube channel",
    handle: customUrl
      ? customUrl.startsWith("@")
        ? customUrl
        : `@${customUrl}`
      : null,
    thumbnailUrl:
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url ||
      item.snippet?.thumbnails?.high?.url ||
      null,
    subscriberCount: item.statistics?.hiddenSubscriberCount
      ? null
      : numberOrNull(item.statistics?.subscriberCount),
    videoCount: numberOrNull(item.statistics?.videoCount),
    viewCount: numberOrNull(item.statistics?.viewCount),
    uploadsPlaylistId:
      item.contentDetails?.relatedPlaylists?.uploads || null,
  };
}

export interface YouTubeVideoSummary {
  id: string;
  title: string;
  publishedAt: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
}

export async function fetchRecentVideos(
  accessToken: string,
  channel: YouTubeChannel,
  limit = 25,
): Promise<YouTubeVideoSummary[]> {
  if (!channel.uploadsPlaylistId) return [];
  const playlistParams = new URLSearchParams({
    part: "contentDetails",
    playlistId: channel.uploadsPlaylistId,
    maxResults: String(Math.min(Math.max(limit, 1), 50)),
  });
  const playlistResponse = await fetch(
    `${YOUTUBE_API_BASE}/playlistItems?${playlistParams}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
  );
  const playlist = (await playlistResponse.json().catch(() => ({}))) as {
    items?: Array<{ contentDetails?: { videoId?: string } }>;
  };
  if (!playlistResponse.ok) {
    throw new YouTubeApiError(
      "Postbeam could not read your recent YouTube videos.",
      playlistResponse.status === 401 ? 401 : 502,
      "youtube_videos_error",
    );
  }
  const ids = (playlist.items ?? [])
    .map((item) => item.contentDetails?.videoId)
    .filter((id): id is string => Boolean(id));
  if (ids.length === 0) return [];

  const videoParams = new URLSearchParams({
    part: "snippet,statistics",
    id: ids.join(","),
  });
  const videosResponse = await fetch(
    `${YOUTUBE_API_BASE}/videos?${videoParams}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
  );
  const videos = (await videosResponse.json().catch(() => ({}))) as {
    items?: Array<{
      id: string;
      snippet?: { title?: string; publishedAt?: string };
      statistics?: {
        viewCount?: string;
        likeCount?: string;
        commentCount?: string;
      };
    }>;
  };
  if (!videosResponse.ok) {
    throw new YouTubeApiError(
      "Postbeam could not read your YouTube video statistics.",
      videosResponse.status === 401 ? 401 : 502,
      "youtube_video_stats_error",
    );
  }

  const byId = new Map((videos.items ?? []).map((video) => [video.id, video]));
  return ids.flatMap((id) => {
    const video = byId.get(id);
    if (!video) return [];
    return [
      {
        id,
        title: video.snippet?.title || "Untitled video",
        publishedAt: video.snippet?.publishedAt || new Date(0).toISOString(),
        views: numberOrNull(video.statistics?.viewCount) ?? 0,
        likes: numberOrNull(video.statistics?.likeCount) ?? 0,
        comments: numberOrNull(video.statistics?.commentCount) ?? 0,
        // The Data API does not expose share counts.
        shares: 0,
      },
    ];
  });
}

export interface YouTubeUploadInput {
  fileSize: number;
  fileType: string;
  title: string;
  description: string;
  tags: string[];
  privacyStatus: "private" | "unlisted" | "public";
}

export interface YouTubeUploadResult {
  id: string;
  url: string;
  privacyStatus: string;
  uploadStatus: string | null;
}

export type YouTubeChunkResult =
  | { complete: false; receivedBytes: number }
  | { complete: true; video: YouTubeUploadResult };

/** Step 1: open a Google resumable-upload session (metadata only). */
export async function startResumableUpload(
  accessToken: string,
  input: YouTubeUploadInput,
): Promise<string> {
  const metadata = {
    snippet: {
      title: input.title,
      description: input.description,
      tags: input.tags,
      categoryId: "22", // People & Blogs
    },
    status: {
      privacyStatus: input.privacyStatus,
      selfDeclaredMadeForKids: false,
    },
  };

  const startParams = new URLSearchParams({
    uploadType: "resumable",
    part: "snippet,status",
  });
  const startResponse = await fetch(`${YOUTUBE_UPLOAD_URL}?${startParams}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(input.fileSize),
      "X-Upload-Content-Type": input.fileType || "video/*",
    },
    body: JSON.stringify(metadata),
    cache: "no-store",
  });
  const sessionUrl = startResponse.headers.get("location");
  if (!startResponse.ok || !sessionUrl) {
    const detail = (await startResponse.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new YouTubeApiError(
      detail.error?.message ||
        "YouTube would not start the upload. Check the connection and try again.",
      startResponse.status === 401 ? 401 : 502,
      "youtube_upload_start_error",
    );
  }
  return sessionUrl;
}

function parseRangeHeader(range: string | null): number {
  // Google answers 308 with "Range: bytes=0-8388607" (0-based),
  // meaning that many + 1 bytes have been received.
  const match = range?.match(/bytes=0-(\d+)/);
  return match ? Number(match[1]) + 1 : 0;
}

async function readChunkResponse(
  response: Response,
  session: YouTubeUploadSession,
): Promise<YouTubeChunkResult> {
  if (response.status === 308) {
    return {
      complete: false,
      receivedBytes: parseRangeHeader(response.headers.get("range")),
    };
  }
  const uploaded = (await response.json().catch(() => ({}))) as {
    id?: string;
    status?: { privacyStatus?: string; uploadStatus?: string };
    error?: { message?: string };
  };
  if (!response.ok || !uploaded.id) {
    throw new YouTubeApiError(
      uploaded.error?.message ||
        "YouTube did not finish receiving the video. Please try the upload again.",
      response.status === 401 ? 401 : 502,
      "youtube_upload_error",
    );
  }
  return {
    complete: true,
    video: {
      id: uploaded.id,
      url: `https://www.youtube.com/watch?v=${uploaded.id}`,
      privacyStatus: uploaded.status?.privacyStatus || session.privacyStatus,
      uploadStatus: uploaded.status?.uploadStatus || null,
    },
  };
}

/**
 * Step 2: forward one chunk (the browser sends 8 MB at a time).
 * Non-final chunks must be a multiple of 256 KB — Google's rule.
 */
export async function uploadChunk(
  accessToken: string,
  session: YouTubeUploadSession,
  chunk: ArrayBuffer,
  offset: number,
): Promise<YouTubeChunkResult> {
  const end = offset + chunk.byteLength - 1;
  const response = await fetch(session.sessionUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": session.fileType || "video/*",
      "Content-Length": String(chunk.byteLength),
      "Content-Range": `bytes ${offset}-${end}/${session.totalBytes}`,
    },
    body: chunk,
    cache: "no-store",
  });
  return readChunkResponse(response, session);
}

/** Ask Google how many bytes it has — used to resume after a drop. */
export async function uploadStatus(
  accessToken: string,
  session: YouTubeUploadSession,
): Promise<YouTubeChunkResult> {
  const response = await fetch(session.sessionUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Length": "0",
      "Content-Range": `bytes */${session.totalBytes}`,
    },
    cache: "no-store",
  });
  return readChunkResponse(response, session);
}

export async function revokeConnection(
  connection: YouTubeConnection,
): Promise<void> {
  const token = connection.refreshToken || connection.accessToken;
  if (!token) return;
  await fetch(GOOGLE_REVOKE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
    cache: "no-store",
  }).catch(() => undefined);
}

/** Reject cross-site POSTs to state-changing API routes. */
export function assertSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    throw new YouTubeApiError(
      "This request did not come from Postbeam.",
      403,
      "cross_origin_request",
    );
  }
}
