import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import {
  getInstagramConfig,
  PlatformApiError,
  uploadInstagramChunk,
  type InstagramUploadSession,
} from "@/lib/server/instagram";
import { assertSameOrigin, unsealPayload } from "@/lib/server/oauthShared";
import {
  INSTAGRAM_PUBLISH_COOKIE,
  INSTAGRAM_PUBLISH_SEAL,
  resolveInstagramConnection,
} from "../route";

export async function PUT(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "instagram");
    if (gate) return gate;
    const config = getInstagramConfig(request);
    const sealed = request.cookies.get(INSTAGRAM_PUBLISH_COOKIE)?.value;
    const session = sealed
      ? await unsealPayload<InstagramUploadSession>(INSTAGRAM_PUBLISH_SEAL, config.appSecret, sealed)
      : null;
    const conn = await resolveInstagramConnection(request);
    if (!conn || !session) {
      return NextResponse.json(
        { error: "Instagram upload session expired. Try again." },
        { status: 401 },
      );
    }
    const offset = Number(request.nextUrl.searchParams.get("offset") ?? 0);
    const chunk = await request.arrayBuffer();
    if (!Number.isFinite(offset) || offset < 0 || offset + chunk.byteLength > session.fileSize) {
      return NextResponse.json({ error: "Instagram chunk is out of range. Try again." }, { status: 400 });
    }
    await uploadInstagramChunk(session.uploadUrl, conn.accessToken, offset, session.fileSize, chunk);
    return NextResponse.json({ receivedBytes: offset + chunk.byteLength });
  } catch (e) {
    const err = e instanceof PlatformApiError
      ? e
      : new PlatformApiError("Instagram chunk upload failed.", 502, "instagram_publish_error");
    console.error("[instagram/publish/chunk] failed:", err.status, err.code, err.message);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
