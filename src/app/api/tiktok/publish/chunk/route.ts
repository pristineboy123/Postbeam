import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { getTikTokConfig, readTikTokUploadSession } from "@/lib/server/tiktok";
export async function PUT(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "tiktok");
    if (gate) return gate;
    const config = getTikTokConfig(request);
    const session = await readTikTokUploadSession(request, config);
    if (!session) return NextResponse.json({ error: "Upload session expired. Start again." }, { status: 401 });
    const offset = Number(request.nextUrl.searchParams.get("offset") ?? 0);
    const buf = Buffer.from(await request.arrayBuffer());
    const end = offset + buf.length - 1;
    const res = await fetch(session.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": request.headers.get("content-type") || "video/mp4", "Content-Length": String(buf.length), "Content-Range": `bytes ${offset}-${end}/${session.fileSize}` },
      body: buf, cache: "no-store",
    });
    if (!res.ok) return NextResponse.json({ error: `TikTok rejected a chunk (${res.status}).` }, { status: 502 });
    return NextResponse.json({ receivedBytes: offset + buf.length, complete: offset + buf.length >= session.fileSize, publishId: session.publishId });
  } catch {
    return NextResponse.json({ error: "Chunk upload failed. Please try again." }, { status: 502 });
  }
}
