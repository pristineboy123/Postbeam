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
    // thumbnails.set can be refused while YouTube is still processing the
    // just-uploaded video; retry a few times before giving up.
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await setYouTubeThumbnail(connection.accessToken, videoId, image, contentType);
        lastError = null;
        break;
      } catch (e) {
        lastError = e;
        console.error(`[youtube/thumbnail] attempt ${attempt} failed for ${videoId}:`, e);
        if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 5000));
      }
    }
    if (lastError) throw lastError;
    const response = NextResponse.json({ set: true });
    if (changed) {
      await writeConnection(response, request, connection, config);
      if (auth) {
        await savePlatformConnection(auth.memberId, "youtube", connection, connection.channel.title);
      }
    }
    return response;
  } catch (error) {
    console.error("[youtube/thumbnail] failed:", error);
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
