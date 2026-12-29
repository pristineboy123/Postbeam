import { NextRequest, NextResponse } from "next/server";
import { deleteStored } from "@/lib/server/storage";
import { ownsStoredPath } from "@/lib/storagePath";
import { requirePlatform } from "@/lib/server/planGate";
import {
  getInstagramConfig,
  PlatformApiError,
  readInstagramConnection,
  writeInstagramConnection,
  type InstagramConnection,
} from "@/lib/server/instagram";
import { publishInstagramFromBlob } from "@/lib/server/instagramBlob";
import { requireMember } from "@/lib/server/memberSession";
import { loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";
import { assertSameOrigin } from "@/lib/server/oauthShared";

// Streaming the whole file to Meta + polling processing can take minutes.
export const maxDuration = 300;

/** Instagram connection from the sealed cookie, else the Neon copy. */
export async function resolveInstagramConnection(
  request: NextRequest,
): Promise<InstagramConnection | null> {
  const config = getInstagramConfig(request);
  let conn = config.configured ? await readInstagramConnection(request, config) : null;
  if (!conn) {
    const auth = await requireMember(request).catch(() => null);
    if (auth) {
      conn = await loadPlatformConnection<InstagramConnection>(auth.memberId, "instagram").catch(() => null);
    }
  }
  return conn;
}

/**
 * Post Now to Instagram. The browser first uploads the video to private
 * storage (any size, multipart); this route then streams it to
 * Meta in ONE rupload POST. Meta does not advance its accepted offset
 * for small partial chunk POSTs (412 OffsetInvalidError), so chunking
 * through this server can never work for files over one chunk.
 */
export async function POST(request: NextRequest) {
  let videoPathname: string | null = null;
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "instagram");
    if (gate) return gate;
    const config = getInstagramConfig(request);
    if (!config.configured) {
      return NextResponse.json({ error: "Instagram is not configured on Postbeam yet." }, { status: 503 });
    }
    const auth = await requireMember(request).catch(() => null);
    if (!auth) {
      return NextResponse.json({ error: "Sign in with Google first, then post." }, { status: 401 });
    }
    const conn = await resolveInstagramConnection(request);
    if (!conn) {
      return NextResponse.json(
        { error: "Connect Instagram in Accounts first." },
        { status: 401 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      fileSize?: number; caption?: string; videoPathname?: string;
    };
    videoPathname = body.videoPathname ?? null;
    if (!body.fileSize || !videoPathname) {
      return NextResponse.json({ error: "Missing video upload." }, { status: 400 });
    }
    if (!ownsStoredPath(videoPathname, auth.memberId)) {
      return NextResponse.json({ error: "That upload does not belong to your account." }, { status: 403 });
    }
    const { mediaId, permalink, username } = await publishInstagramFromBlob(
      conn,
      (body.caption ?? "").slice(0, 2200),
      videoPathname,
      body.fileSize,
    );
    const response = NextResponse.json({
      published: true,
      mediaId,
      permalink,
      username,
    });
    await writeInstagramConnection(response, request, conn, config);
    await savePlatformConnection(
      auth.memberId, "instagram", conn,
      conn.user.username ? `@${conn.user.username}` : conn.user.name ?? "Instagram",
    ).catch(() => undefined);
    return response;
  } catch (e) {
    const err = e instanceof PlatformApiError
      ? e
      : new PlatformApiError(
          e instanceof Error ? e.message : "Instagram publish failed.",
          502, "instagram_publish_error",
        );
    console.error("[instagram/publish] failed:", err.status, err.code, err.message);
    return NextResponse.json({ error: err.message }, { status: err.status });
  } finally {
    // The stored copy was only staging for this post; never keep it.
    await deleteStored(videoPathname);
  }
}
