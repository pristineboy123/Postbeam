import { NextRequest, NextResponse } from "next/server";
import {
  assertSameOrigin,
  clearCookie,
  getYouTubeConfig,
  readConnection,
  revokeConnection,
  YouTubeApiError,
  YOUTUBE_CONNECTION_COOKIE,
} from "@/lib/server/youtube";
import { requireMember } from "@/lib/server/memberSession";
import { deletePlatformConnection } from "@/lib/server/scheduled";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const config = getYouTubeConfig(request);
    const connection = config.configured
      ? await readConnection(request, config)
      : null;
    if (connection) await revokeConnection(connection);
    const auth = await requireMember(request).catch(() => null);
    if (auth) await deletePlatformConnection(auth.memberId, "youtube");

    const response = NextResponse.json({ connected: false });
    clearCookie(response, request, YOUTUBE_CONNECTION_COOKIE);
    return response;
  } catch (error) {
    const status = error instanceof YouTubeApiError ? error.status : 500;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Postbeam could not disconnect YouTube.",
      },
      { status },
    );
  }
}
