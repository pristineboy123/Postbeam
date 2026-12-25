import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import {
  getInstagramConfig,
  PlatformApiError,
  publishInstagramContainer,
  waitForInstagramContainer,
  type InstagramUploadSession,
} from "@/lib/server/instagram";
import { assertSameOrigin, clearCookie, unsealPayload } from "@/lib/server/oauthShared";
import {
  INSTAGRAM_PUBLISH_COOKIE,
  INSTAGRAM_PUBLISH_SEAL,
  resolveInstagramConnection,
} from "../route";

// Polling Meta processing + publishing can take a couple of minutes.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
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
    await waitForInstagramContainer(session.containerId, conn.accessToken);
    const { mediaId, permalink } = await publishInstagramContainer(
      session.igUserId,
      conn.accessToken,
      session.containerId,
    );
    const response = NextResponse.json({
      published: true,
      mediaId,
      permalink,
      username: conn.user.username,
    });
    clearCookie(response, request, INSTAGRAM_PUBLISH_COOKIE);
    return response;
  } catch (e) {
    const err = e instanceof PlatformApiError
      ? e
      : new PlatformApiError("Instagram publish failed.", 502, "instagram_publish_error");
    console.error("[instagram/publish/finish] failed:", err.status, err.code, err.message);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
