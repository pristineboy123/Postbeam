import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import { getMetaConfig, readMetaConnection, setFacebookVideoThumbnail, selectedMetaPage } from "@/lib/server/meta";
import { assertSameOrigin, unsealPayload, clearCookie } from "@/lib/server/oauthShared";
import { META_PUBLISH_COOKIE } from "../route";
const GRAPH = "https://graph.facebook.com/v21.0";
export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const gate = await requirePlatform(request, "facebook");
  if (gate) return gate;
  const config = getMetaConfig(request);
  const conn = config.configured ? await readMetaConnection(request, config) : null;
  const sealed = request.cookies.get(META_PUBLISH_COOKIE)?.value;
  const session = sealed ? await unsealPayload<{ sessionId: string; videoId: string; pageId: string }>("postbeam-meta-publish-v1", config.appSecret, sealed) : null;
  const page = conn?.pages.find((pg) => pg.id === session?.pageId) ?? selectedMetaPage(conn);
  if (!page || !session) return NextResponse.json({ error: "Facebook upload session expired." }, { status: 401 });
  const form = await request.formData().catch(() => null);
  const title = form ? String(form.get("title") ?? "") : "";
  const description = form ? String(form.get("description") ?? "") : "";
  const thumbnail = form?.get("thumbnail");
  const thumbnailFile = thumbnail instanceof File && thumbnail.size > 0 ? thumbnail : null;
  const body = new URLSearchParams({ upload_phase: "finish", upload_session_id: session.sessionId, access_token: page.accessToken, title: title ?? "", description: description ?? "", published: "true" });
  const res = await fetch(`${GRAPH}/${page.id}/videos`, { method: "POST", body });
  const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string } };
  if (!res.ok || !data.success) return NextResponse.json({ error: data.error?.message ?? "Facebook publish failed." }, { status: 502 });
  let thumbnailSet = false;
  let thumbnailError: string | undefined;
  if (thumbnailFile && session.videoId) {
    try {
      if (thumbnailFile.size > 2 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/.test(thumbnailFile.type)) {
        throw new Error("Thumbnail must be a JPG/PNG/WebP under 2MB.");
      }
      await setFacebookVideoThumbnail(
        page.accessToken,
        session.videoId,
        await thumbnailFile.arrayBuffer(),
        thumbnailFile.type || "image/jpeg",
      );
      thumbnailSet = true;
    } catch (e) {
      thumbnailError = e instanceof Error ? e.message : "Facebook refused the thumbnail.";
    }
  }
  const response = NextResponse.json({ published: true, videoId: session.videoId, pageName: page.name, thumbnailSet, thumbnailError });
  clearCookie(response, request, META_PUBLISH_COOKIE);
  return response;
}
