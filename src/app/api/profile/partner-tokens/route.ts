import { NextRequest, NextResponse } from "next/server";
import { requireMember } from "@/lib/server/memberSession";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { listMemberPartnerTokens, revokeMemberPartnerToken } from "@/lib/server/partnerApi";

export const maxDuration = 60;

/** Member's connected partner apps (CutX etc.) — list + revoke. */
export async function GET(request: NextRequest) {
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const tokens = await listMemberPartnerTokens(auth.memberId).catch(() => []);
  return NextResponse.json({ tokens }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: string };
  if (body.action === "revoke" && body.id) {
    const ok = await revokeMemberPartnerToken(auth.memberId, body.id).catch(() => false);
    return NextResponse.json({ ok });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
