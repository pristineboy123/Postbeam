/**
 * oauthShared.ts — SERVER-ONLY helpers shared by the Meta and
 * TikTok OAuth connections (same pattern as youtube.ts).
 *
 * Tokens live ONLY in AES-GCM-encrypted httpOnly cookies until
 * member accounts + a database land. Browser JavaScript never
 * sees a token; pages receive harmless display data only.
 */

import type { NextRequest, NextResponse } from "next/server";

export class PlatformApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 502, code = "platform_api_error") {
    super(message);
    this.name = "PlatformApiError";
    this.status = status;
    this.code = code;
  }
}

export function cleanEnv(value: string | undefined): string {
  return value?.trim().replace(/^["']|["']$/g, "") ?? "";
}

/** Add https:// when the site URL was pasted as a bare domain. */
export function normalizeSiteUrl(value: string): string {
  const clean = value.replace(/\/+$/, "");
  if (!clean) return "";
  return /^https?:\/\//.test(clean) ? clean : `https://${clean}`;
}

export function siteUrlFor(request: NextRequest): string {
  const configured = normalizeSiteUrl(cleanEnv(process.env.NEXT_PUBLIC_SITE_URL));
  return configured || request.nextUrl.origin;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(value.length / 4) * 4, "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomUrlSafe(bytes = 32): string {
  return base64UrlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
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

export function clearCookie(response: NextResponse, request: NextRequest, name: string) {
  response.cookies.set(name, "", cookieOptions(request, 0));
}

/** Reject cross-site POSTs to state-changing API routes. */
export function assertSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    throw new PlatformApiError("This request did not come from Postbeam.", 403, "cross_origin_request");
  }
}

/**
 * Encryption material fallback chain: POSTBEAM_TOKEN_SECRET is
 * the production key; otherwise derive from whichever platform
 * secret is present, so a missing YouTube key never breaks
 * Meta/TikTok (and vice versa). Rotating the secret used simply
 * means reconnecting that platform once.
 */
function tokenMaterial(providerSecret: string): string {
  return (
    cleanEnv(process.env.POSTBEAM_TOKEN_SECRET) ||
    providerSecret ||
    cleanEnv(process.env.YOUTUBE_CLIENT_SECRET) ||
    cleanEnv(process.env.META_APP_SECRET) ||
    cleanEnv(process.env.TIKTOK_CLIENT_SECRET)
  );
}

async function encryptionKey(label: string, providerSecret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${label}:${tokenMaterial(providerSecret)}`),
  );
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealPayload(
  label: string, providerSecret: string, payload: unknown,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(label, providerSecret),
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  return `v1.${base64UrlEncode(iv)}.${base64UrlEncode(new Uint8Array(ciphertext))}`;
}

export async function unsealPayload<T>(
  label: string, providerSecret: string, sealed: string,
): Promise<T | null> {
  try {
    const [version, ivPart, ciphertextPart] = sealed.split(".");
    if (version !== "v1" || !ivPart || !ciphertextPart) return null;
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64UrlDecode(ivPart) },
      await encryptionKey(label, providerSecret),
      base64UrlDecode(ciphertextPart),
    );
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  } catch {
    return null;
  }
}
