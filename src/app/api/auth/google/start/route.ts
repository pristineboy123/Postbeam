import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleSignInUrl,
  getGoogleAuthConfig,
  GOOGLE_STATE_COOKIE,
  GOOGLE_VERIFIER_COOKIE,
} from "@/lib/server/auth";
import {
  cookieOptions,
  pkceChallenge,
  randomUrlSafe,
} from "@/lib/server/youtube";

export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  if (!config.configured) {
    return NextResponse.redirect(
      new URL("/?auth=not-configured", config.siteUrl),
    );
  }

  const state = randomUrlSafe(32);
  const verifier = randomUrlSafe(64);
  const response = NextResponse.redirect(
    buildGoogleSignInUrl(config, state, await pkceChallenge(verifier)),
  );
  response.cookies.set(
    GOOGLE_STATE_COOKIE,
    state,
    cookieOptions(request, 60 * 10),
  );
  response.cookies.set(
    GOOGLE_VERIFIER_COOKIE,
    verifier,
    cookieOptions(request, 60 * 10),
  );
  const returnTo = request.nextUrl.searchParams.get("returnTo") ?? "";
  if (returnTo.startsWith("/") && !returnTo.startsWith("//")) {
    response.cookies.set("postbeam_return_to", returnTo.slice(0, 500), cookieOptions(request, 60 * 10));
  }
  return response;
}
