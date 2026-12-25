import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { ensureFreshTikTokConnection, getTikTokConfig, initTikTokDirectPost, isTikTokConnectionCurrent, PlatformApiError, readTikTokConnection, TIKTOK_RECONNECT_MESSAGE, writeTikTokConnection, writeTikTokUploadSession, type TikTokConnection } from "@/lib/server/tiktok";
import { requireMember } from "@/lib/server/memberSession";
import { deletePlatformConnection, loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";
import { parseTikTokOptions, validateTikTokOptions } from "@/lib/tiktokOptions";
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "tiktok");
    if (gate) return gate;
    const config = getTikTokConfig(request);
    if (!config.configured) return NextResponse.json({ error: "TikTok is not configured yet." }, { status: 503 });
    let connection = await readTikTokConnection(request, config);
    const auth = await requireMember(request).catch(() => null);
    if (!connection && auth) connection = await loadPlatformConnection<TikTokConnection>(auth.memberId, "tiktok").catch(() => null);
    if (!connection) return NextResponse.json({ error: "Connect TikTok first." }, { status: 401 });
    if (!(await isTikTokConnectionCurrent(config, connection))) {
      if (auth) await deletePlatformConnection(auth.memberId, "tiktok").catch(() => undefined);
      return NextResponse.json({ error: TIKTOK_RECONNECT_MESSAGE }, { status: 401 });
    }
    const body = (await request.json().catch(() => ({}))) as { title?: unknown; fileSize?: unknown; tiktokOptions?: unknown };
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const fileSize = typeof body.fileSize === "number" ? body.fileSize : 0;
    if (!title || !fileSize || fileSize > 2 * 1024 * 1024 * 1024) return NextResponse.json({ error: "Give the video a title and pick a file under 2 GB." }, { status: 400 });
    const tiktokOptions = parseTikTokOptions(body.tiktokOptions);
    const optionsProblem = validateTikTokOptions(tiktokOptions);
    if (optionsProblem) return NextResponse.json({ error: optionsProblem }, { status: 400 });
    const fresh = await ensureFreshTikTokConnection(config, connection);
    const session = await initTikTokDirectPost(fresh.connection.accessToken, title, fileSize, tiktokOptions);
    const res = NextResponse.json({ started: true, chunkBytes: session.chunkBytes, publishId: session.publishId, uploadUrl: session.uploadUrl });
    await writeTikTokUploadSession(res, request, session, config);
    await writeTikTokConnection(res, request, fresh.connection, config);
    if (auth) await savePlatformConnection(auth.memberId, "tiktok", fresh.connection, fresh.connection.user.displayName);
    return res;
  } catch (e) {
    // Exact error in Vercel logs — the client only ever saw a summary, so
    // past TikTok failures were undiagnosable ("unknown").
    console.error("[tiktok/publish] failed:", e);
    const err = e instanceof PlatformApiError ? e : new PlatformApiError("TikTok post could not start.", 502, "tiktok_publish_error");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
