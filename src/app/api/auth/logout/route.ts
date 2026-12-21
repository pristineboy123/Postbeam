import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/server/auth";
import { assertSameOrigin, clearCookie } from "@/lib/server/youtube";

/**
 * POST /api/auth/logout
 * Signs the member out of Postbeam (clears the session cookie).
 * Their Google account and YouTube connection are untouched.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
  } catch {
    return NextResponse.json({ signedOut: false }, { status: 403 });
  }
  const response = NextResponse.json({ signedOut: true });
  clearCookie(response, request, SESSION_COOKIE);
  return response;
}
