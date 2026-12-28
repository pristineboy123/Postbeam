import { NextRequest, NextResponse } from "next/server";
import { connectGateRedirect } from "@/lib/server/planGate";
import { randomUrlSafe } from "@/lib/server/oauthShared";
import {
  buildLinkedInAuthorizationUrl, cookieOptions, getLinkedInConfig, LINKEDIN_STATE_COOKIE,
} from "@/lib/server/linkedin";

export async function GET(request: NextRequest) {
  const config = getLinkedInConfig(request);
  const gate = await connectGateRedirect(request, "linkedin", config.siteUrl);
  if (gate) return gate;
  if (!config.configured) {
    return NextResponse.redirect(new URL("/accounts?linkedin=not-configured", config.siteUrl));
  }
  const state = randomUrlSafe();
  const response = NextResponse.redirect(buildLinkedInAuthorizationUrl(config, state));
  response.cookies.set(LINKEDIN_STATE_COOKIE, state, cookieOptions(request, 60 * 10));
  return response;
}
