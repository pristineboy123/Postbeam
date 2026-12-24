import { NextRequest, NextResponse } from "next/server";
import { requirePlatform } from "@/lib/server/planGate";
import {
  ensureFreshTikTokConnection, fetchTikTokCreatorInfo, getTikTokConfig,
  isTikTokConnectionCurrent, PlatformApiError, readTikTokConnection,
  TIKTOK_RECONNECT_MESSAGE, writeTikTokConnection, type TikTokConnection,
} from "@/lib/server/tiktok";
import { requireMember } from "@/lib/server/memberSession";
import { deletePlatformConnection, loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatform(request, "tiktok");
    if (gate) return gate;
    const config = getTikTokConfig(request);
    if (!config.configured) return NextResponse.json({ error: "TikTok is not configured yet." }, { status: 503 });
    let connection = await readTikTokConnection(request, config);
    const auth = await requireMember(request).catch(() => null);
    if (!connection && auth) connection = await loadPlatformConnection<TikTokConnection>(auth.memberId, "tiktok").catch(() => null);
    if (!connection) return NextResponse.json({ error: "Connect TikTok in Accounts first, then choose your TikTok posting settings here." }, { status: 401 });
    if (!(await isTikTokConnectionCurrent(config, connection))) {
      if (auth) await deletePlatformConnection(auth.memberId, "tiktok").catch(() => undefined);
      return NextResponse.json({ error: TIKTOK_RECONNECT_MESSAGE }, { status: 401 });
    }
    const fresh = await ensureFreshTikTokConnection(config, connection);
    const creator = await fetchTikTokCreatorInfo(fresh.connection.accessToken);
    const res = NextResponse.json({ creator });
    if (fresh.changed) {
      await writeTikTokConnection(res, request, fresh.connection, config);
      if (auth) await savePlatformConnection(auth.memberId, "tiktok", fresh.connection, fresh.connection.user.displayName);
    }
    return res;
  } catch (e) {
    const err = e instanceof PlatformApiError ? e : new PlatformApiError("Could not load your TikTok creator settings.", 502, "tiktok_creator_info_error");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
