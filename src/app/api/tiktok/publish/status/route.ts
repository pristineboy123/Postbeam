import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { ensureFreshTikTokConnection, fetchTikTokPublishStatus, getTikTokConfig, PlatformApiError, readTikTokConnection, readTikTokUploadSession } from "@/lib/server/tiktok";
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const gate = await requirePlatform(request, "tiktok");
    if (gate) return gate;
    const config = getTikTokConfig(request);
    const connection = await readTikTokConnection(request, config);
    const session = await readTikTokUploadSession(request, config);
    if (!connection || !session) return NextResponse.json({ error: "No TikTok upload in progress." }, { status: 401 });
    const fresh = await ensureFreshTikTokConnection(config, connection);
    const status = await fetchTikTokPublishStatus(fresh.connection.accessToken, session.publishId);
    if (status.status === "FAILED") {
      console.error("[tiktok/publish/status] FAILED:", JSON.stringify(status));
    }
    return NextResponse.json({ status: status.status ?? "UNKNOWN", failReason: status.fail_reason ?? null });
  } catch (e) {
    console.error("[tiktok/publish/status] failed:", e);
    const err = e instanceof PlatformApiError ? e : new PlatformApiError("Could not check TikTok status.", 502, "tiktok_status_error");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
