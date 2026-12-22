import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, readSession } from "@/lib/server/auth";
import { getMemberForSession, markNoticeRead } from "@/lib/server/db";
import { assertSameOrigin } from "@/lib/server/youtube";

export async function POST(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try { assertSameOrigin(request); } catch {
    return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as { noticeId?: string };
  const member = await getMemberForSession(session).catch(() => null);
  if (!member || !body.noticeId) return NextResponse.json({ error: "Notice not found" }, { status: 404 });
  await markNoticeRead(member.id, body.noticeId);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
