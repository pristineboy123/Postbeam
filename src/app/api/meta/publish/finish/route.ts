import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import { getMetaConfig, readMetaConnection } from "@/lib/server/meta";
import { assertSameOrigin, unsealPayload, clearCookie } from "@/lib/server/oauthShared";
import { META_PUBLISH_COOKIE } from "../route";
const GRAPH = "https://graph.facebook.com/v21.0";
export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const gate = await requirePlatform(request, "facebook");
  if (gate) return gate;
  const config = getMetaConfig(request);
  const conn = config.configured ? await readMetaConnection(request, config) : null;
  const page = conn?.pages[0];
  const sealed = request.cookies.get(META_PUBLISH_COOKIE)?.value;
  const session = sealed ? await unsealPayload<{ sessionId: string; videoId: string; pageId: string }>("postbeam-meta-publish-v1", config.appSecret, sealed) : null;
  if (!page || !session) return NextResponse.json({ error: "Facebook upload session expired." }, { status: 401 });
  const { title, description } = (await request.json().catch(() => ({}))) as { title?: string; description?: string };
  const body = new URLSearchParams({ upload_phase: "finish", upload_session_id: session.sessionId, access_token: page.accessToken, title: title ?? "", description: description ?? "", published: "true" });
  const res = await fetch(`${GRAPH}/${page.id}/videos`, { method: "POST", body });
  const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string } };
  if (!res.ok || !data.success) return NextResponse.json({ error: data.error?.message ?? "Facebook publish failed." }, { status: 502 });
  const response = NextResponse.json({ published: true, videoId: session.videoId, pageName: page.name });
  clearCookie(response, request, META_PUBLISH_COOKIE);
  return response;
}
