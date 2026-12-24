import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { requireMember } from "@/lib/server/memberSession";
import { loadPlatformConnection, savePlatformConnection } from "@/lib/server/scheduled";
import {
  getMetaConfig, publicMetaConnection, readMetaConnection,
  writeMetaConnection, type MetaConnection,
} from "@/lib/server/meta";

export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const config = getMetaConfig(request);
  if (!config.configured) return NextResponse.json({ error: "Facebook is not configured." }, { status: 400 });
  const { pageId } = (await request.json().catch(() => ({}))) as { pageId?: string };
  if (!pageId) return NextResponse.json({ error: "Choose a Page." }, { status: 400 });
  const auth = await requireMember(request).catch(() => null);
  let conn = await readMetaConnection(request, config);
  if (!conn && auth) conn = await loadPlatformConnection<MetaConnection>(auth.memberId, "meta").catch(() => null);
  if (!conn) return NextResponse.json({ error: "Connect Facebook in Accounts first." }, { status: 401 });
  const page = conn.pages.find((p) => p.id === pageId);
  if (!page) return NextResponse.json({ error: "That Page is no longer available. Reconnect Facebook and choose again." }, { status: 400 });
  const connection: MetaConnection = { ...conn, selectedPageId: page.id };
  if (auth) await savePlatformConnection(auth.memberId, "meta", connection, page.name);
  const response = NextResponse.json({ configured: true, ...publicMetaConnection(connection) });
  await writeMetaConnection(response, request, connection, config);
  return response;
}
