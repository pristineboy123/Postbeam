import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  isOwnerSession,
  readSession,
  SESSION_COOKIE,
} from "@/lib/server/auth";
import { deleteMember, recordDeletionFeedback } from "@/lib/server/db";
import { isDeletionReason } from "@/lib/deletionReasons";
import { META_CONNECTION_COOKIE, META_STATE_COOKIE } from "@/lib/server/meta";
import { INSTAGRAM_CONNECTION_COOKIE, INSTAGRAM_STATE_COOKIE } from "@/lib/server/instagram";
import { LINKEDIN_CONNECTION_COOKIE, LINKEDIN_STATE_COOKIE } from "@/lib/server/linkedin";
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
  const body = (await request.json().catch(() => ({}))) as {
    reason?: unknown;
    detail?: unknown;
  };
  const reason = isDeletionReason(body.reason) ? body.reason : "Other";
  const detail =
    typeof body.detail === "string" ? body.detail.trim().slice(0, 1000) : "";
  const feedbackSaved = await recordDeletionFeedback(
    session.email,
    reason,
    detail,
  ).catch(() => false);
  await deleteMember(session.sub, session.email).catch(() => false);
  const response = NextResponse.json({ deleted: true, feedbackSaved });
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
    INSTAGRAM_CONNECTION_COOKIE,
    INSTAGRAM_STATE_COOKIE,
    LINKEDIN_CONNECTION_COOKIE,
    LINKEDIN_STATE_COOKIE,
  ]) {
    clearCookie(response, request, cookie);
  }
  return response;
}
