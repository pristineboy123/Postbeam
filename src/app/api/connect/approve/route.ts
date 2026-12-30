import { NextRequest, NextResponse } from "next/server";
import { requireMember } from "@/lib/server/memberSession";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { createConnectCode, getPartnerById, validScopes } from "@/lib/server/partnerApi";

export const maxDuration = 60;

/** Signed-in member approves a partner (CutX); returns one-time code redirect. */
export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in to Postbeam first." }, { status: 401 });
  if (auth.member?.blocked) {
    return NextResponse.json({ error: "Your Postbeam account is suspended." }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    partnerId?: string; redirectUri?: string; state?: string; scopes?: string[];
  };
  if (!body.partnerId || !body.redirectUri) {
    return NextResponse.json({ error: "Missing partner or redirect." }, { status: 400 });
  }
  const partner = await getPartnerById(body.partnerId).catch(() => null);
  if (!partner) return NextResponse.json({ error: "That partner is not active." }, { status: 404 });
  if (!partner.redirectUris.includes(body.redirectUri)) {
    return NextResponse.json({ error: "That redirect address is not registered for this partner." }, { status: 400 });
  }
  const requested = body.scopes?.length ? validScopes(body.scopes) : validScopes(partner.scopes);
  const scopes = requested.filter((s) => partner.scopes.includes(s));
  const code = await createConnectCode({
    partnerId: partner.id, memberId: auth.memberId, scopes, redirectUri: body.redirectUri,
  });
  const url = new URL(body.redirectUri);
  url.searchParams.set("code", code);
  if (body.state) url.searchParams.set("state", body.state);
  return NextResponse.json({ redirectUrl: url.toString() });
}
