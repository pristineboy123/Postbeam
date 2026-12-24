import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import {
  assertSameOrigin,
  ensureFreshConnection,
  readConnection,
  requireYouTubeConfig,
  setYouTubeThumbnail,
  writeConnection,
  YouTubeApiError,
  type YouTubeConnection,
} from "@/lib/server/youtube";
import { requireMember } from "@/lib/server/memberSession";
import { loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";

export const maxDuration = 60;

/** Set the custom thumbnail on a just-uploaded YouTube video. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "youtube");
    if (gate) return gate;
    const videoId = request.nextUrl.searchParams.get("videoId") ?? "";
    if (!/^[\w-]{6,}$/.test(videoId)) {
      return NextResponse.json({ error: "Missing video id." }, { status: 400 });
    }
    const contentType = request.headers.get("content-type") ?? "";
    if (!/^image\/(jpeg|png|webp)$/.test(contentType)) {
      return NextResponse.json(
        { error: "Thumbnail must be a JPG, PNG or WebP image." },
        { status: 400 },
      );
    }
    const image = await request.arrayBuffer();
    if (image.byteLength === 0 || image.byteLength > 2 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Thumbnail must be under 2MB for YouTube." },
        { status: 400 },
      );
    }
    const config = requireYouTubeConfig(request);
    let stored = await readConnection(request, config);
    const auth = await requireMember(request).catch(() => null);
    if (!stored && auth) {
      stored = await loadPlatformConnection<YouTubeConnection>(auth.memberId, "youtube").catch(() => null);
    }
    if (!stored) {
      return NextResponse.json(
        { error: "Connect YouTube first, then try again." },
        { status: 401 },
      );
    }
    const { connection, changed } = await ensureFreshConnection(config, stored);
    await setYouTubeThumbnail(connection.accessToken, videoId, image, contentType);
    const response = NextResponse.json({ set: true });
    if (changed) {
      await writeConnection(response, request, connection, config);
      if (auth) {
        await savePlatformConnection(auth.memberId, "youtube", connection, connection.channel.title);
      }
    }
    return response;
  } catch (error) {
    const status = error instanceof YouTubeApiError ? error.status : 502;
    return NextResponse.json(
      {
        set: false,
        error: error instanceof Error ? error.message : "YouTube thumbnail failed.",
      },
      { status },
    );
  }
}
