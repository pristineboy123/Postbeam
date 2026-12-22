import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import { getMetaConfig, readMetaConnection } from "@/lib/server/meta";
import { assertSameOrigin, sealPayload, cookieOptions } from "@/lib/server/oauthShared";
const GRAPH = "https://graph.facebook.com/v21.0";
export const META_PUBLISH_COOKIE = "postbeam_meta_publish";
export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const gate = await requirePlatform(request, "facebook");
  if (gate) return gate;
  const config = getMetaConfig(request);
  const conn = config.configured ? await readMetaConnection(request, config) : null;
  const page = conn?.pages[0];
  if (!conn || !page) return NextResponse.json({ error: "Connect Facebook in Accounts first." }, { status: 401 });
  const { fileSize } = (await request.json().catch(() => ({}))) as { fileSize?: number };
  if (!fileSize) return NextResponse.json({ error: "Missing file size." }, { status: 400 });
  const body = new URLSearchParams({ upload_phase: "start", file_size: String(fileSize), access_token: page.accessToken });
  const res = await fetch(`${GRAPH}/${page.id}/videos`, { method: "POST", body });
  const data = (await res.json().catch(() => ({}))) as { upload_session_id?: string; video_id?: string; error?: { message?: string } };
  if (!res.ok || !data.upload_session_id) return NextResponse.json({ error: data.error?.message ?? "Facebook upload could not start." }, { status: 502 });
  const response = NextResponse.json({ started: true, chunkBytes: 4 * 1024 * 1024, pageName: page.name });
  response.cookies.set(META_PUBLISH_COOKIE, await sealPayload("postbeam-meta-publish-v1", config.appSecret, { sessionId: data.upload_session_id, videoId: data.video_id, pageId: page.id }), cookieOptions(request, 3600));
  return response;
}
