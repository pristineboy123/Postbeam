/**
 * auth.ts — SERVER-ONLY Google sign-in for Postbeam members.
 *
 * Flow: /api/auth/google/start → Google (openid email profile,
 * state + PKCE) → /api/auth/google/callback → encrypted httpOnly
 * session cookie (30 days). No Postbeam passwords, ever.
 *
 * The same Google Cloud OAuth client as YouTube is reused:
 * GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET fall back to the
 * YOUTUBE_* keys already in .env.local, so Pristine only has to
 * add one redirect URI in Google Cloud:
 *   http://localhost:3000/api/auth/google/callback
 * (and the live https equivalent after hosting).
 *
 * Until member accounts/database land, the session cookie is the
 * account: it carries the Google subject id, name, email and
 * picture — never tokens. Owner/Admin access is granted when
 * the signed-in email matches POSTBEAM_OWNER_EMAIL.
 */

import type { NextRequest, NextResponse } from "next/server";
import { OWNER_EMAIL } from "../owner";
import {
  cookieOptions,
  sealPayload,
  unsealPayload,
  type YouTubeConfig,
} from "./youtube";

export const SESSION_COOKIE = "postbeam_session";
export const GOOGLE_STATE_COOKIE = "postbeam_google_oauth_state";
export const GOOGLE_VERIFIER_COOKIE = "postbeam_google_pkce_verifier";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL =
  "https://openidconnect.googleapis.com/v1/userinfo";

export interface GoogleAuthConfig {
  clientId: string;
  clientSecret: string;
  siteUrl: string;
  redirectUri: string;
  configured: boolean;
  missing: string[];
  ownerEmail: string;
}

export interface PostbeamSession {
  /** Google subject id — the stable member id. */
  sub: string;
  email: string;
  name: string;
  picture: string | null;
  emailVerified: boolean;
  issuedAt: string;
  expiresAt: number;
}

function cleanEnv(value: string | undefined): string {
  return value?.trim().replace(/^["']|["']$/g, "") ?? "";
}

function normalizeSiteUrl(value: string): string {
  const clean = value.replace(/\/+$/, "");
  if (!clean) return "";
  return /^https?:\/\//.test(clean) ? clean : `https://${clean}`;
}

export function getGoogleAuthConfig(
  request: NextRequest,
): GoogleAuthConfig {
  const clientId =
    cleanEnv(process.env.GOOGLE_CLIENT_ID) ||
    cleanEnv(process.env.YOUTUBE_CLIENT_ID);
  const clientSecret =
    cleanEnv(process.env.GOOGLE_CLIENT_SECRET) ||
    cleanEnv(process.env.YOUTUBE_CLIENT_SECRET);
  const configuredSiteUrl = normalizeSiteUrl(
    cleanEnv(process.env.NEXT_PUBLIC_SITE_URL),
  );
  const siteUrl = configuredSiteUrl || request.nextUrl.origin;
  const missing: string[] = [];
  if (!clientId) missing.push("GOOGLE_CLIENT_ID (or YOUTUBE_CLIENT_ID)");
  if (!clientSecret) {
    missing.push("GOOGLE_CLIENT_SECRET (or YOUTUBE_CLIENT_SECRET)");
  }
  return {
    clientId,
    clientSecret,
    siteUrl,
    redirectUri: `${siteUrl}/api/auth/google/callback`,
    configured: missing.length === 0,
    missing,
    ownerEmail: (cleanEnv(process.env.POSTBEAM_OWNER_EMAIL) || OWNER_EMAIL).toLowerCase(),
  };
}

/** Shape the shared seal helpers expect. */
function sealConfig(config: GoogleAuthConfig): YouTubeConfig {
  return {
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    siteUrl: config.siteUrl,
    redirectUri: config.redirectUri,
    configured: config.configured,
    missing: config.missing,
  };
}

export function buildGoogleSignInUrl(
  config: GoogleAuthConfig,
  state: string,
  codeChallenge: string,
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${GOOGLE_AUTH_URL}?${params}`;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  picture?: string;
}

/** Exchange the code and read the member's Google profile. */
export async function exchangeGoogleCode(
  config: GoogleAuthConfig,
  code: string,
  codeVerifier: string,
): Promise<PostbeamSession> {
  const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      code_verifier: codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri,
    }),
    cache: "no-store",
  });
  const token = (await tokenResponse.json().catch(() => ({}))) as GoogleTokenResponse;
  if (!tokenResponse.ok || !token.access_token) {
    throw new Error(
      token.error_description ||
        "Google would not complete sign-in. Please try again.",
    );
  }

  const userResponse = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${token.access_token}` },
    cache: "no-store",
  });
  const user = (await userResponse.json().catch(() => ({}))) as GoogleUserInfo;
  if (!userResponse.ok || !user.sub || !user.email) {
    throw new Error("Google did not share your profile. Please try again.");
  }
  if (user.email_verified === false || user.email_verified === "false") {
    throw new Error(
      "That Google email is not verified yet. Verify it with Google, then sign in again.",
    );
  }

  return {
    sub: user.sub,
    email: user.email,
    name: user.name?.trim() || user.email.split("@")[0],
    picture: user.picture || null,
    emailVerified: true, // unverified emails were rejected above
    issuedAt: new Date().toISOString(),
    expiresAt: Date.now() + SESSION_MAX_AGE * 1000,
  };
}

export async function readSession(
  request: NextRequest,
  config: GoogleAuthConfig,
): Promise<PostbeamSession | null> {
  const sealed = request.cookies.get(SESSION_COOKIE)?.value;
  if (!sealed || !config.configured) return null;
  const session = await unsealPayload<PostbeamSession>(
    sealed,
    sealConfig(config),
  );
  if (!session?.sub || !session.email) return null;
  if (session.expiresAt < Date.now()) return null;
  return session;
}

export async function writeSession(
  response: NextResponse,
  request: NextRequest,
  session: PostbeamSession,
  config: GoogleAuthConfig,
) {
  response.cookies.set(
    SESSION_COOKIE,
    await sealPayload(session, sealConfig(config)),
    cookieOptions(request, SESSION_MAX_AGE),
  );
}

export function isOwnerSession(
  session: PostbeamSession | null,
  config: GoogleAuthConfig,
): boolean {
  return Boolean(
    session &&
      config.ownerEmail &&
      session.email.toLowerCase() === config.ownerEmail,
  );
}

/** The only session shape safe to send to the browser. */
export function publicSession(
  session: PostbeamSession | null,
  config: GoogleAuthConfig,
) {
  return {
    signedIn: Boolean(session),
    configured: config.configured,
    isOwner: isOwnerSession(session, config),
    user: session
      ? {
          name: session.name,
          email: session.email,
          picture: session.picture,
        }
      : null,
  };
}
