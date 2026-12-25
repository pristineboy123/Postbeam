import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import {
  createInstagramReelsContainer,
  getInstagramConfig,
  PlatformApiError,
  readInstagramConnection,
  writeInstagramConnection,
  type InstagramConnection,
  type InstagramUploadSession,
} from "@/lib/server/instagram";
import { requireMember } from "@/lib/server/memberSession";
import { loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";
import { assertSameOrigin, sealPayload, cookieOptions } from "@/lib/server/oauthShared";

export const INSTAGRAM_PUBLISH_COOKIE = "postbeam_instagram_publish";
export const INSTAGRAM_PUBLISH_SEAL = "postbeam-instagram-publish-v1";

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

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "instagram");
    if (gate) return gate;
    const config = getInstagramConfig(request);
    if (!config.configured) {
      return NextResponse.json({ error: "Instagram is not configured on Postbeam yet." }, { status: 503 });
    }
    const conn = await resolveInstagramConnection(request);
    if (!conn) {
      return NextResponse.json(
        { error: "Connect Instagram in Accounts first." },
        { status: 401 },
      );
    }
    const { fileSize, caption } = (await request.json().catch(() => ({}))) as {
      fileSize?: number; caption?: string;
    };
    if (!fileSize) return NextResponse.json({ error: "Missing file size." }, { status: 400 });
    const { containerId, uploadUrl } = await createInstagramReelsContainer(
      conn.user.id,
      conn.accessToken,
      caption ?? "",
    );
    const session: InstagramUploadSession = {
      containerId, uploadUrl, igUserId: conn.user.id, fileSize,
    };
    const response = NextResponse.json({
      started: true,
      chunkBytes: 4 * 1024 * 1024,
      username: conn.user.username,
    });
    await writeInstagramConnection(response, request, conn, config);
    const auth = await requireMember(request).catch(() => null);
    if (auth) {
      await savePlatformConnection(
        auth.memberId, "instagram", conn,
        conn.user.username ? `@${conn.user.username}` : conn.user.name ?? "Instagram",
      ).catch(() => undefined);
    }
    response.cookies.set(
      INSTAGRAM_PUBLISH_COOKIE,
      await sealPayload(INSTAGRAM_PUBLISH_SEAL, config.appSecret, session),
      cookieOptions(request, 3600),
    );
    return response;
  } catch (e) {
    const err = e instanceof PlatformApiError
      ? e
      : new PlatformApiError("Instagram upload could not start.", 502, "instagram_publish_error");
    console.error("[instagram/publish] init failed:", err.status, err.code, err.message);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
