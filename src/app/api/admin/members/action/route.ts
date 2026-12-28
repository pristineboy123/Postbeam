import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, isOwnerSession, readSession } from "@/lib/server/auth";
import { applyMemberAction, type MemberAction } from "@/lib/server/db";
import { assertSameOrigin } from "@/lib/server/youtube";

const ACTIONS: MemberAction[] = ["set-plan","block","unblock","delete","grant-admin","revoke-admin","reset-connections","send-notice","adjust-x-credits","refund-record","remove-plan-grant"];

export async function POST(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!isOwnerSession(session, config)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try { assertSameOrigin(request); } catch {
    return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    memberId?: string | null; action?: string; value?: Record<string, unknown>;
  };
  if (!body.action || !ACTIONS.includes(body.action as MemberAction)) {
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
  const result = await applyMemberAction(
    body.memberId ?? null, body.action as MemberAction, body.value ?? {}, session?.email ?? null,
  );
  return NextResponse.json(result, { status: result.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
