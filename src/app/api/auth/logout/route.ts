import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/server/auth";
import { assertSameOrigin, clearCookie } from "@/lib/server/youtube";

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
