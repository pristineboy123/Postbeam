import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { requirePlatform } from "@/lib/server/planGate";
import {
  ensureFreshLinkedInConnection,
  getLinkedInConfig,
  PlatformApiError,
  readLinkedInConnection,
  writeLinkedInConnection,
  type LinkedInConnection,
} from "@/lib/server/linkedin";
import { publishLinkedInFromBlob } from "@/lib/server/linkedinBlob";
import { requireMember } from "@/lib/server/memberSession";
import { loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";
import { assertSameOrigin } from "@/lib/server/oauthShared";

// Uploading parts to LinkedIn + polling processing can take minutes.
export const maxDuration = 300;

/**
 * Post Now to LinkedIn (personal profile). The browser first uploads the
 * video to private Blob storage (any size, multipart); this route then
 * sends it to LinkedIn in its instructed byte-range parts, waits for
 * processing, and creates the post.
 */
export async function POST(request: NextRequest) {
  let videoPathname: string | null = null;
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "linkedin");
    if (gate) return gate;
    const config = getLinkedInConfig(request);
    if (!config.configured) {
      return NextResponse.json(
        { error: "LinkedIn is not configured on Postbeam yet — the owner still needs to add the LinkedIn developer app keys." },
        { status: 503 },
      );
    }
    const auth = await requireMember(request).catch(() => null);
    if (!auth) {
      return NextResponse.json({ error: "Sign in with Google first, then post." }, { status: 401 });
    }
    let conn = await readLinkedInConnection(request, config);
    if (!conn) {
      conn = await loadPlatformConnection<LinkedInConnection>(auth.memberId, "linkedin").catch(() => null);
    }
    if (!conn) {
      return NextResponse.json({ error: "Connect LinkedIn in Accounts first." }, { status: 401 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      fileSize?: number; title?: string; caption?: string; videoPathname?: string;
    };
    videoPathname = body.videoPathname ?? null;
    if (!body.fileSize || !videoPathname) {
      return NextResponse.json({ error: "Missing video upload." }, { status: 400 });
    }
    if (!videoPathname.startsWith(`scheduled/${auth.memberId}/`)) {
      return NextResponse.json({ error: "That upload does not belong to your account." }, { status: 403 });
    }
    const { connection, changed } = await ensureFreshLinkedInConnection(config, conn);
    const title = (body.title ?? "").trim();
    const caption = (body.caption ?? "").trim();
    const commentary = caption ? `${title}\n\n${caption}` : title;
    const url = await publishLinkedInFromBlob(config, connection, {
      title,
      commentary: commentary.slice(0, 3000),
      videoPathname,
      fileSize: body.fileSize,
    });
    const response = NextResponse.json({ published: true, url, name: connection.user.name });
    if (changed) await writeLinkedInConnection(response, request, connection, config);
    await savePlatformConnection(auth.memberId, "linkedin", connection, connection.user.name).catch(() => undefined);
    return response;
  } catch (e) {
    const err = e instanceof PlatformApiError
      ? e
      : new PlatformApiError(
          e instanceof Error ? e.message : "LinkedIn publish failed.",
          502, "linkedin_publish_error",
        );
    console.error("[linkedin/publish] failed:", err.status, err.code, err.message);
    return NextResponse.json({ error: err.message }, { status: err.status });
  } finally {
    if (videoPathname) await del(videoPathname).catch(() => undefined);
  }
}
