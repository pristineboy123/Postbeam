import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import {
  clearCookie, LINKEDIN_CONNECTION_COOKIE, PlatformApiError,
} from "@/lib/server/linkedin";
import { requireMember } from "@/lib/server/memberSession";
import { deletePlatformConnection } from "@/lib/server/scheduled";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const auth = await requireMember(request).catch(() => null);
    if (auth) await deletePlatformConnection(auth.memberId, "linkedin");
    const response = NextResponse.json({ connected: false });
    clearCookie(response, request, LINKEDIN_CONNECTION_COOKIE);
    return response;
  } catch (err) {
    const status = err instanceof PlatformApiError ? err.status : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Postbeam could not disconnect LinkedIn." },
      { status },
    );
  }
}
