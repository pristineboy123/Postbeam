import { NextRequest, NextResponse } from "next/server";
import { exchangeConnectCode } from "@/lib/server/partnerApi";
import { apiError } from "@/lib/server/partnerHttp";

export const maxDuration = 60;

/** CutX server exchanges the member's one-time approval code for a member token. */
export async function POST(request: NextRequest) {
  const partnerKey = request.headers.get("x-postbeam-partner-key")?.trim() ?? "";
  const body = (await request.json().catch(() => ({}))) as { code?: string; redirectUri?: string };
  if (!partnerKey || !body.code || !body.redirectUri) {
    return apiError(400, "invalid_request", "Send X-Postbeam-Partner-Key header plus {code, redirectUri}.");
  }
  const result = await exchangeConnectCode(partnerKey, body.code, body.redirectUri).catch(() => null);
  if (!result) {
    return apiError(401, "invalid_code", "Code is invalid, expired, already used, or redirectUri does not match.");
  }
  return NextResponse.json({
    accessToken: result.token,
    tokenType: "Bearer",
    scopes: result.scopes,
    partner: { id: result.partner.id, name: result.partner.name },
    member: result.member
      ? { id: result.member.id, email: result.member.email, name: result.member.name, plan: result.member.plan }
      : null,
  });
}
