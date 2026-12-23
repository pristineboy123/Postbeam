import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, readSession } from "@/lib/server/auth";
import {
  attributeReferral,
  getMemberForSession,
  getReferralSummary,
  isDatabaseConfigured,
  REFERRAL_COOKIE,
  upsertMemberDetailed,
} from "@/lib/server/db";

export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!session) {
    return NextResponse.json({ error: "Sign in to see your referrals." }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Referral database is not connected yet." }, { status: 503 });
  }
  await upsertMemberDetailed(session).catch(() => null);
  const refCode = request.cookies.get(REFERRAL_COOKIE)?.value;
  if (refCode) {
    await attributeReferral(session, refCode, { isNewMember: false, allowRecent: true }).catch(() => false);
  }
  const member = await getMemberForSession(session).catch(() => null);
  if (!member) return NextResponse.json({ error: "Member not found." }, { status: 404 });
  const summary = await getReferralSummary(member.id);
  const link = summary?.code
    ? `${config.siteUrl.replace(/\/$/, "")}/?ref=${encodeURIComponent(summary.code)}`
    : null;
  return NextResponse.json(
    { ...summary, link },
    { headers: { "Cache-Control": "no-store" } },
  );
}
