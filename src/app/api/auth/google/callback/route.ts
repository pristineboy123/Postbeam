import { NextRequest, NextResponse } from "next/server";
import {
  exchangeGoogleCode,
  getGoogleAuthConfig,
  writeSession,
  GOOGLE_STATE_COOKIE,
  GOOGLE_VERIFIER_COOKIE,
} from "@/lib/server/auth";
import { clearCookie, timingSafeEqual } from "@/lib/server/youtube";
import { attributeReferral, getMemberForSession, REFERRAL_COOKIE, upsertMember } from "@/lib/server/db";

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
    const existing = await getMemberForSession(session).catch(() => null);
    await upsertMember(session).catch(() => false);
    const refCode = request.cookies.get(REFERRAL_COOKIE)?.value;
    if (refCode) {
      await attributeReferral(session, refCode, {
        isNewMember: !existing,
        allowRecent: true,
      }).catch(() => false);
    }
    const member = await getMemberForSession(session).catch(() => null);
    if (member?.blocked) return finish("/?blocked=1");
    const returnTo = request.cookies.get("postbeam_return_to")?.value ?? "";
    const safeReturn = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/dashboard?welcome=google";
    const response = finish(safeReturn);
    clearCookie(response, request, "postbeam_return_to");
    await writeSession(response, request, session, config);
    return response;
  } catch {
    return finish("/?auth=error");
  }
}
