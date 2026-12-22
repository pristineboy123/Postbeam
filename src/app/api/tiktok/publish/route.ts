import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { ensureFreshTikTokConnection, getTikTokConfig, initTikTokDirectPost, PlatformApiError, readTikTokConnection, writeTikTokConnection, writeTikTokUploadSession } from "@/lib/server/tiktok";
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "tiktok");
    if (gate) return gate;
    const config = getTikTokConfig(request);
    if (!config.configured) return NextResponse.json({ error: "TikTok is not configured yet." }, { status: 503 });
    const connection = await readTikTokConnection(request, config);
    if (!connection) return NextResponse.json({ error: "Connect TikTok first." }, { status: 401 });
    const body = (await request.json().catch(() => ({}))) as { title?: unknown; fileSize?: unknown };
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const fileSize = typeof body.fileSize === "number" ? body.fileSize : 0;
    if (!title || !fileSize || fileSize > 2 * 1024 * 1024 * 1024) return NextResponse.json({ error: "Give the video a title and pick a file under 2 GB." }, { status: 400 });
    const fresh = await ensureFreshTikTokConnection(config, connection);
    const session = await initTikTokDirectPost(fresh.connection.accessToken, title, fileSize);
    const res = NextResponse.json({ started: true, chunkBytes: session.chunkBytes, publishId: session.publishId, uploadUrl: session.uploadUrl });
    await writeTikTokUploadSession(res, request, session, config);
    if (fresh.changed) await writeTikTokConnection(res, request, fresh.connection, config);
    return res;
  } catch (e) {
    const err = e instanceof PlatformApiError ? e : new PlatformApiError("TikTok post could not start.", 502, "tiktok_publish_error");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
