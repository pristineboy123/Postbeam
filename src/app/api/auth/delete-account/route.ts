import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  isOwnerSession,
  readSession,
  SESSION_COOKIE,
} from "@/lib/server/auth";
import { deleteMember } from "@/lib/server/db";
import { META_CONNECTION_COOKIE, META_STATE_COOKIE } from "@/lib/server/meta";
import {
  TIKTOK_CONNECTION_COOKIE,
  TIKTOK_STATE_COOKIE,
  TIKTOK_UPLOAD_COOKIE,
} from "@/lib/server/tiktok";
import {
  assertSameOrigin,
  clearCookie,
  YOUTUBE_CONNECTION_COOKIE,
  YOUTUBE_STATE_COOKIE,
  YOUTUBE_UPLOAD_SESSION_COOKIE,
  YOUTUBE_VERIFIER_COOKIE,
} from "@/lib/server/youtube";

/**
 * POST /api/auth/delete-account
 * Real account deletion: removes the member row from Neon
 * (when connected), clears platform connection cookies
 * (YouTube/TikTok/Meta) and the session cookie. The client
 * clears localStorage and redirects home. Owner is blocked.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
  } catch {
    return NextResponse.json({ deleted: false }, { status: 403 });
  }
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!session) {
    return NextResponse.json(
      { deleted: false, error: "Sign in first, then delete your account." },
      { status: 401 },
    );
  }
  if (isOwnerSession(session, config)) {
    return NextResponse.json(
      {
        deleted: false,
        error:
          "The owner account cannot be deleted — it controls Postbeam Admin. Sign in with a member account to delete that account instead.",
      },
      { status: 403 },
    );
  }
  await deleteMember(session.sub, session.email).catch(() => false);
  const response = NextResponse.json({ deleted: true });
  for (const cookie of [
    SESSION_COOKIE,
    YOUTUBE_CONNECTION_COOKIE,
    YOUTUBE_UPLOAD_SESSION_COOKIE,
    YOUTUBE_STATE_COOKIE,
    YOUTUBE_VERIFIER_COOKIE,
    TIKTOK_CONNECTION_COOKIE,
    TIKTOK_UPLOAD_COOKIE,
    TIKTOK_STATE_COOKIE,
    META_CONNECTION_COOKIE,
    META_STATE_COOKIE,
  ]) {
    clearCookie(response, request, cookie);
  }
  return response;
}
