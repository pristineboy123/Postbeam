import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  publicSession,
  readSession,
} from "@/lib/server/auth";
import {
  attributeReferral,
  evaluateReferralsForMember,
  getBillingStateForSession,
  getMemberForSession,
  isAdminSession,
  listUnreadNotices,
  REFERRAL_COOKIE,
  upsertMemberDetailed,
} from "@/lib/server/db";

export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  const saved = session
    ? await upsertMemberDetailed(session)
    : { ok: false, error: null };
  if (session) {
    const refCode = request.cookies.get(REFERRAL_COOKIE)?.value;
    if (refCode) {
      await attributeReferral(session, refCode, {
        isNewMember: false,
        allowRecent: true,
      }).catch(() => false);
    }
  }
  let member = session
    ? await getMemberForSession(session).catch(() => null)
    : null;
  if (member && !member.blocked) {
    await evaluateReferralsForMember(member.id).catch(() => null);
    member = (await getMemberForSession(session as NonNullable<typeof session>).catch(() => null)) ?? member;
  }
  const billing = session
    ? await getBillingStateForSession(session).catch(() => null)
    : null;
  const notices = member && !member.blocked
    ? await listUnreadNotices(member.id).catch(() => [])
    : [];
  return NextResponse.json(
    {
      ...publicSession(session, config),
      memberId: member?.id ?? session?.sub ?? null,
      isAdmin: await isAdminSession(session, config.ownerEmail).catch(() => false),
      role: member?.role ?? "member",
      plan: member?.plan ?? null,
      paidPlan: member?.paidPlan ?? null,
      rewardPlan: member?.rewardUntil && new Date(member.rewardUntil).getTime() > Date.now() ? member.rewardPlan : null,
      rewardUntil: member?.rewardUntil && new Date(member.rewardUntil).getTime() > Date.now() ? member.rewardUntil : null,
      grantedPlan: member?.grantedPlan && (!member.grantUntil || new Date(member.grantUntil).getTime() > Date.now()) ? member.grantedPlan : null,
      grantUntil: member?.grantedPlan && member.grantUntil && new Date(member.grantUntil).getTime() > Date.now() ? member.grantUntil : null,
      prepaidPlan: member?.prepaidUntil && new Date(member.prepaidUntil).getTime() > Date.now() ? member.prepaidPlan : null,
      prepaidUntil: member?.prepaidUntil && new Date(member.prepaidUntil).getTime() > Date.now() ? member.prepaidUntil : null,
      planSource: member?.planSource ?? null,
      planUntil: member?.planUntil ?? null,
      referralCode: member?.referralCode ?? null,
      billingPeriod: billing?.period ?? null,
      paymentsCount: billing?.paymentsCount ?? 0,
      subscriptionStatus: billing?.subscriptionStatus ?? null,
      cancelAtPeriodEnd: billing?.cancelAtPeriodEnd ?? false,
      currentPeriodEnd: billing?.currentPeriodEnd ?? null,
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
