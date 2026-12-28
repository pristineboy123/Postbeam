import type { NextRequest, NextResponse } from "next/server";
import {
  cleanEnv, clearCookie, cookieOptions, PlatformApiError,
  sealPayload, siteUrlFor, unsealPayload,
} from "./oauthShared";
import {
  buildLinkedInAuthorizationUrl,
  escapeLinkedInCommentary,
  linkedInCreatePostBody,
  linkedInFinalizeUploadBody,
  linkedInInitializeUploadBody,
  LINKEDIN_SCOPES,
  type LinkedInUploadInstruction,
  type LinkedInUploadSession,
} from "../linkedinShared";

export {
  buildLinkedInAuthorizationUrl,
  escapeLinkedInCommentary,
  linkedInCreatePostBody,
  linkedInFinalizeUploadBody,
  linkedInInitializeUploadBody,
  LINKEDIN_SCOPES,
};
export type { LinkedInUploadInstruction, LinkedInUploadSession };

export { clearCookie, cookieOptions, PlatformApiError };
export const LINKEDIN_STATE_COOKIE = "postbeam_linkedin_oauth_state";
export const LINKEDIN_CONNECTION_COOKIE = "postbeam_linkedin_connection";
const SEAL_LABEL = "postbeam-linkedin-cookie-v1";
const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
const USERINFO_URL = "https://api.linkedin.com/v2/userinfo";
const REST_BASE = "https://api.linkedin.com/rest";
/** LinkedIn monthly API version (YYYYMM). Bump periodically; each version
 * is supported for at least a year, then hard-errors. Override in Vercel
 * with LINKEDIN_API_VERSION if LinkedIn sunsets this one. */
export const LINKEDIN_DEFAULT_API_VERSION = "202611";
export const LINKEDIN_MAX_VIDEO_BYTES = 500 * 1024 * 1024;

export interface LinkedInConfig {
  clientId: string; clientSecret: string; siteUrl: string;
  redirectUri: string; configured: boolean; missing: string[];
  apiVersion: string;
}

export interface LinkedInUser {
  /** OpenID Connect subject — pairwise id for this app. */
  sub: string;
  name: string;
  pictureUrl: string | null;
}

export interface LinkedInConnection {
  user: LinkedInUser;
  connectedAt: string;
  accessToken: string;
  /** Only present if LinkedIn approved this app for programmatic refresh
   * tokens (Marketing Developer Platform partners). Self-serve apps do
   * not get one — members reconnect roughly every 60 days instead. */
  refreshToken: string | null;
  refreshTokenExpiresAt: number | null;
  accessTokenExpiresAt: number;
  scope: string;
}

export interface PublicLinkedInConnection {
  connected: true;
  connectedAt: string;
  user: LinkedInUser;
  accessTokenExpiresAt: number;
  /** True when expiry is within 7 days — warn before scheduled posts fail. */
  expiringSoon: boolean;
}

export function getLinkedInConfig(request: NextRequest): LinkedInConfig {
  const clientId = cleanEnv(process.env.LINKEDIN_CLIENT_ID);
  const clientSecret = cleanEnv(process.env.LINKEDIN_CLIENT_SECRET);
  const siteUrl = siteUrlFor(request);
  const missing: string[] = [];
  if (!clientId) missing.push("LINKEDIN_CLIENT_ID");
  if (!clientSecret) missing.push("LINKEDIN_CLIENT_SECRET");
  const apiVersion = cleanEnv(process.env.LINKEDIN_API_VERSION) || LINKEDIN_DEFAULT_API_VERSION;
  return {
    clientId, clientSecret, siteUrl,
    redirectUri: `${siteUrl}/api/auth/linkedin/callback`,
    configured: missing.length === 0, missing, apiVersion,
  };
}

interface LinkedInTokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function postTokenForm(body: URLSearchParams): Promise<LinkedInTokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body, cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as LinkedInTokenResponse;
  if (!res.ok || !data.access_token) {
    throw new PlatformApiError(
      data.error_description
        ? `LinkedIn could not complete the connection: ${data.error_description}`
        : "LinkedIn could not complete the connection. Check the client ID, secret and redirect URI in the LinkedIn developer app, then try again.",
      res.status === 400 || res.status === 401 ? 401 : 502,
      data.error || "linkedin_token_error",
    );
  }
  return data;
}

export async function exchangeLinkedInCode(
  config: LinkedInConfig, code: string,
): Promise<LinkedInTokenResponse> {
  return postTokenForm(new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
  }));
}

export const LINKEDIN_RECONNECT_MESSAGE =
  "Your LinkedIn connection has expired (LinkedIn access lasts about 60 days). Open Accounts and reconnect LinkedIn, then try again.";

export async function refreshLinkedInConnection(
  config: LinkedInConfig, connection: LinkedInConnection,
): Promise<LinkedInConnection> {
  if (!connection.refreshToken) {
    throw new PlatformApiError(LINKEDIN_RECONNECT_MESSAGE, 401, "linkedin_reconnect_required");
  }
  const token = await postTokenForm(new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: connection.refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  }));
  return {
    ...connection,
    accessToken: token.access_token as string,
    refreshToken: token.refresh_token || connection.refreshToken,
    refreshTokenExpiresAt: token.refresh_token_expires_in
      ? Date.now() + token.refresh_token_expires_in * 1000
      : connection.refreshTokenExpiresAt,
    accessTokenExpiresAt: Date.now() + (token.expires_in ?? 5184000) * 1000,
    scope: token.scope || connection.scope,
  };
}

export async function ensureFreshLinkedInConnection(
  config: LinkedInConfig, connection: LinkedInConnection, force = false,
): Promise<{ connection: LinkedInConnection; changed: boolean }> {
  if (!force && connection.accessTokenExpiresAt > Date.now() + 60_000) {
    return { connection, changed: false };
  }
  return { connection: await refreshLinkedInConnection(config, connection), changed: true };
}

export async function fetchLinkedInUser(accessToken: string): Promise<LinkedInUser> {
  const res = await fetch(USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as {
    sub?: string; name?: string; given_name?: string; family_name?: string; picture?: string;
  };
  if (!res.ok || !data.sub) {
    throw new PlatformApiError(
      res.status === 401
        ? LINKEDIN_RECONNECT_MESSAGE
        : "Postbeam connected to LinkedIn but could not read your profile.",
      res.status === 401 ? 401 : 502,
      "linkedin_user_error",
    );
  }
  const name = data.name?.trim()
    || [data.given_name, data.family_name].filter(Boolean).join(" ").trim()
    || "LinkedIn profile";
  return { sub: data.sub, name, pictureUrl: data.picture ?? null };
}

export async function readLinkedInConnection(
  request: NextRequest, config: LinkedInConfig,
): Promise<LinkedInConnection | null> {
  const sealed = request.cookies.get(LINKEDIN_CONNECTION_COOKIE)?.value;
  if (!sealed) return null;
  const parsed = await unsealPayload<LinkedInConnection>(SEAL_LABEL, config.clientSecret, sealed);
  if (!parsed?.user?.sub || !parsed.accessToken) return null;
  return parsed;
}

export async function writeLinkedInConnection(
  response: NextResponse, request: NextRequest,
  connection: LinkedInConnection, config: LinkedInConfig,
) {
  response.cookies.set(
    LINKEDIN_CONNECTION_COOKIE,
    await sealPayload(SEAL_LABEL, config.clientSecret, connection),
    cookieOptions(request, 60 * 60 * 24 * 60),
  );
}

export function publicLinkedInConnection(c: LinkedInConnection): PublicLinkedInConnection {
  return {
    connected: true,
    connectedAt: c.connectedAt,
    user: c.user,
    accessTokenExpiresAt: c.accessTokenExpiresAt,
    expiringSoon: c.accessTokenExpiresAt < Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
}

interface LinkedInErrorBody {
  message?: string;
  code?: string;
  status?: number;
}

async function linkedinRest(
  config: LinkedInConfig,
  accessToken: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ data: Record<string, unknown>; headers: Headers }> {
  const res = await fetch(`${REST_BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Linkedin-Version": config.apiVersion,
      "X-Restli-Protocol-Version": "2.0.0",
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & LinkedInErrorBody;
  if (!res.ok) {
    const detail = typeof data.message === "string" ? data.message : "";
    const friendly =
      res.status === 401
        ? LINKEDIN_RECONNECT_MESSAGE
        : res.status === 403
          ? `LinkedIn refused this post${detail ? `: ${detail}` : ""}. Make sure the Postbeam LinkedIn app has the "Share on LinkedIn" product (w_member_social) and reconnect LinkedIn in Accounts.`
          : res.status === 429
            ? "LinkedIn's daily posting limit for this account is reached. Try again tomorrow."
            : detail
              ? `LinkedIn rejected the post: ${detail}`
              : `LinkedIn rejected the post (${res.status}). Please try again.`;
    throw new PlatformApiError(
      friendly,
      res.status === 401 ? 401 : 502,
      typeof data.code === "string" ? data.code : "linkedin_publish_error",
    );
  }
  return { data, headers: res.headers };
}

export async function initLinkedInVideoUpload(
  config: LinkedInConfig, connection: LinkedInConnection, fileSizeBytes: number,
): Promise<LinkedInUploadSession> {
  if (fileSizeBytes <= 0) {
    throw new PlatformApiError("That video file is empty.", 400, "linkedin_empty_video");
  }
  if (fileSizeBytes > LINKEDIN_MAX_VIDEO_BYTES) {
    throw new PlatformApiError(
      "LinkedIn videos can be at most 500MB. Untick LinkedIn or use a smaller video.",
      400, "linkedin_video_too_large",
    );
  }
  const ownerUrn = `urn:li:person:${connection.user.sub}`;
  const { data } = await linkedinRest(config, connection.accessToken, "/videos?action=initializeUpload", {
    method: "POST",
    body: linkedInInitializeUploadBody(ownerUrn, fileSizeBytes),
  });
  const value = (data.value ?? {}) as {
    video?: string;
    uploadToken?: string;
    uploadInstructions?: Array<{ uploadUrl?: string; firstByte?: number; lastByte?: number }>;
  };
  const instructions = (value.uploadInstructions ?? [])
    .filter((i) => i.uploadUrl && typeof i.firstByte === "number" && typeof i.lastByte === "number")
    .map((i) => ({ uploadUrl: i.uploadUrl as string, firstByte: i.firstByte as number, lastByte: i.lastByte as number }));
  if (!value.video || instructions.length === 0) {
    throw new PlatformApiError("LinkedIn did not start the video upload. Please try again.", 502, "linkedin_init_error");
  }
  return { videoUrn: value.video, uploadToken: value.uploadToken ?? "", instructions };
}

/** Upload one part to its signed URL; returns the ETag LinkedIn requires
 * back at finalize time, in instruction order. */
export async function uploadLinkedInPart(
  instruction: LinkedInUploadInstruction, bytes: Uint8Array,
): Promise<string> {
  const expected = instruction.lastByte - instruction.firstByte + 1;
  if (bytes.byteLength !== expected) {
    throw new PlatformApiError(
      "The stored video size does not match the scheduled post. Please schedule it again.",
      400, "linkedin_part_size_mismatch",
    );
  }
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(instruction.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: bytes as BodyInit,
        cache: "no-store",
      });
      if (res.ok) {
        const etag = res.headers.get("etag");
        if (!etag) {
          throw new PlatformApiError("LinkedIn accepted a video part but returned no ETag. Please try again.", 502, "linkedin_missing_etag");
        }
        return etag;
      }
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      lastError = new PlatformApiError(
        `LinkedIn video part upload failed (${res.status})${detail ? `: ${detail}` : ""}.`,
        502, "linkedin_part_upload_failed",
      );
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      lastError = e instanceof Error ? e : new Error("LinkedIn video part upload failed.");
      if (e instanceof PlatformApiError && e.code === "linkedin_missing_etag") throw e;
    }
    if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 2000));
  }
  throw lastError ?? new Error("LinkedIn video part upload failed.");
}

export async function finalizeLinkedInVideoUpload(
  config: LinkedInConfig, connection: LinkedInConnection,
  session: LinkedInUploadSession, uploadedPartIds: string[],
): Promise<void> {
  await linkedinRest(config, connection.accessToken, "/videos?action=finalizeUpload", {
    method: "POST",
    body: linkedInFinalizeUploadBody(session, uploadedPartIds),
  });
}

export async function waitForLinkedInVideo(
  config: LinkedInConfig, connection: LinkedInConnection, videoUrn: string,
  maxWaitMs = 5 * 60 * 1000,
): Promise<void> {
  const deadline = Date.now() + maxWaitMs;
  for (;;) {
    const { data } = await linkedinRest(
      config, connection.accessToken, `/videos/${encodeURIComponent(videoUrn)}`,
    );
    const status = typeof data.status === "string" ? data.status : "";
    if (status === "AVAILABLE") return;
    if (status === "PROCESSING_FAILED") {
      const reason = typeof data.processingFailureReason === "string" ? data.processingFailureReason : "";
      throw new PlatformApiError(
        `LinkedIn could not process that video${reason ? `: ${reason}` : ""}. LinkedIn takes MP4 videos from 3 seconds to 30 minutes.`,
        502, "linkedin_processing_failed",
      );
    }
    if (Date.now() >= deadline) {
      throw new PlatformApiError(
        "LinkedIn is still processing the video — check your LinkedIn profile shortly before posting it again.",
        502, "linkedin_processing_timeout",
      );
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
}

export async function createLinkedInVideoPost(
  config: LinkedInConfig, connection: LinkedInConnection,
  input: { title: string; commentary: string; videoUrn: string },
): Promise<string> {
  const { headers } = await linkedinRest(config, connection.accessToken, "/posts", {
    method: "POST",
    body: linkedInCreatePostBody({
      authorUrn: `urn:li:person:${connection.user.sub}`,
      commentary: input.commentary,
      title: input.title,
      videoUrn: input.videoUrn,
    }),
  });
  const postUrn = headers.get("x-restli-id");
  return postUrn
    ? `https://www.linkedin.com/feed/update/${postUrn}/`
    : "LinkedIn post published";
}
