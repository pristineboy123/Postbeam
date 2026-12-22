import { NextRequest, NextResponse } from "next/server";
import {
  exchangeGoogleCode,
  getGoogleAuthConfig,
  writeSession,
  GOOGLE_STATE_COOKIE,
  GOOGLE_VERIFIER_COOKIE,
} from "@/lib/server/auth";
import { clearCookie, timingSafeEqual } from "@/lib/server/youtube";
import { upsertMember } from "@/lib/server/db";

/**
 * GET /api/auth/google/callback
 * Google sends the member back here with a code. We verify the
 * CSRF state, exchange the code server-side, read the profile,
 * and set the encrypted Postbeam session cookie.
 */
export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const params = request.nextUrl.searchParams;
  const finish = (path: string) => {
    const response = NextResponse.redirect(new URL(path, config.siteUrl));
    clearCookie(response, request, GOOGLE_STATE_COOKIE);
    clearCookie(response, request, GOOGLE_VERIFIER_COOKIE);
    return response;
  };

  if (!config.configured) return finish("/?auth=not-configured");
  if (params.get("error")) return finish("/?auth=cancelled");

  const code = params.get("code");
  const state = params.get("state");
  const savedState = request.cookies.get(GOOGLE_STATE_COOKIE)?.value;
  const verifier = request.cookies.get(GOOGLE_VERIFIER_COOKIE)?.value;
  if (
    !code ||
    !state ||
    !savedState ||
    !verifier ||
    !timingSafeEqual(state, savedState)
  ) {
    return finish("/?auth=invalid-state");
  }

  try {
    const session = await exchangeGoogleCode(config, code, verifier);
    // Record the member in Neon (non-blocking: upsertMember
    // never throws, and sign-in proceeds without a database).
    await upsertMember(session).catch(() => false);
    const response = finish("/dashboard?welcome=google");
    await writeSession(response, request, session, config);
    return response;
  } catch {
    return finish("/?auth=error");
  }
}
