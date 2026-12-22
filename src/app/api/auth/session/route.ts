import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  publicSession,
  readSession,
} from "@/lib/server/auth";
import {
  getMemberForSession,
  isAdminSession,
  listUnreadNotices,
  upsertMemberDetailed,
} from "@/lib/server/db";

export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  const saved = session
    ? await upsertMemberDetailed(session)
    : { ok: false, error: null };
  const member = session
    ? await getMemberForSession(session).catch(() => null)
    : null;
  const notices = member && !member.blocked
    ? await listUnreadNotices(member.id).catch(() => [])
    : [];
  return NextResponse.json(
    {
      ...publicSession(session, config),
      isAdmin: await isAdminSession(session, config.ownerEmail).catch(() => false),
      role: member?.role ?? "member",
      plan: member?.plan ?? null,
      credits: member?.credits ?? 0,
      blocked: member?.blocked ?? false,
      blockReason: member?.blockReason ?? null,
      connectionsResetAt: member?.connectionsResetAt ?? null,
      notices,
      memberSaved: saved.ok,
      memberError: saved.error,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
