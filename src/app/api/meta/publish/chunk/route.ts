import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import { getMetaConfig, readMetaConnection, selectedMetaPage } from "@/lib/server/meta";
import { assertSameOrigin, unsealPayload } from "@/lib/server/oauthShared";
import { META_PUBLISH_COOKIE } from "../route";
const GRAPH = "https://graph.facebook.com/v21.0";
export async function PUT(request: NextRequest) {
  assertSameOrigin(request);
  const gate = await requirePlatform(request, "facebook");
  if (gate) return gate;
  const config = getMetaConfig(request);
  const conn = config.configured ? await readMetaConnection(request, config) : null;
  const sealed = request.cookies.get(META_PUBLISH_COOKIE)?.value;
  const session = sealed ? await unsealPayload<{ sessionId: string; videoId: string; pageId: string }>("postbeam-meta-publish-v1", config.appSecret, sealed) : null;
  const page = conn?.pages.find((pg) => pg.id === session?.pageId) ?? selectedMetaPage(conn);
  if (!page || !session) return NextResponse.json({ error: "Facebook upload session expired. Try again." }, { status: 401 });
  const offset = Number(request.nextUrl.searchParams.get("offset") ?? 0);
  const chunk = await request.arrayBuffer();
  const form = new FormData();
  form.set("upload_phase", "transfer");
  form.set("upload_session_id", session.sessionId);
  form.set("start_offset", String(offset));
  form.set("access_token", page.accessToken);
  form.set("video_file_chunk", new Blob([chunk]), "chunk.mp4");
  const res = await fetch(`${GRAPH}/${page.id}/videos`, { method: "POST", body: form });
  const data = (await res.json().catch(() => ({}))) as { start_offset?: string; error?: { message?: string } };
  if (!res.ok) return NextResponse.json({ error: data.error?.message ?? "Facebook chunk failed." }, { status: 502 });
  return NextResponse.json({ receivedBytes: Number(data.start_offset ?? offset + chunk.byteLength) });
}
