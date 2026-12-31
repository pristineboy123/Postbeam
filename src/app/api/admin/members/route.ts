import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  isOwnerSession,
  readSession,
} from "@/lib/server/auth";
import { getBachsAdminSummary } from "@/lib/server/bachs";
import { subscriptionGrantsAccess } from "@/lib/server/bachsShared";
import { getDeletionFeedbackSummary, isAdminSession, isDatabaseConfigured, getBillingSummary, listMembers, sanitizeDbError, updateBillingState, upsertMemberDetailed, type DeletionFeedbackSummary } from "@/lib/server/db";

export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!(await isAdminSession(session, config.ownerEmail))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const viewerIsOwner = isOwnerSession(session, config);
  const databaseConnected = isDatabaseConfigured();
  let members: Awaited<ReturnType<typeof listMembers>> = [];
  let deletionFeedback: DeletionFeedbackSummary = { total: 0, counts: [], recent: [] };
  let billing: Record<string, unknown> = { mrr: 0, activeSubscriptions: 0, collectedSandbox: 0, collectedLive: 0, paymentsCount: 0, source: "database", environment: null, balanceTotalUsd: null, balances: [] };
  let databaseError: string | null = null;
  if (databaseConnected && session) {
    const saved = await upsertMemberDetailed(session);
    if (!saved.ok) databaseError = saved.error;
    try {
      members = await listMembers();
      deletionFeedback = await getDeletionFeedbackSummary();
      billing = { ...billing, ...(await getBillingSummary().catch(() => ({}))) };
      // Prefer Bachs itself so Admin corresponds to the Bachs dashboard;
      // DB webhook mirror is only a fallback if the API/scope fails.
      const bachs = await getBachsAdminSummary().catch(() => null);
      if (bachs) {
        const { subscriptions, ...summary } = bachs;
        billing = { ...billing, ...summary, source: "bachs" };
        // Backfill subscription dates/status from Bachs when the webhook
        // mirror is missing them, so Admin always shows when each paid
        // plan renews or ends. Match by subscription/customer id first,
        // then email. A live granting subscription also repairs a missed
        // webhook plan; a cancelled one only downgrades on an id match.
        let changed = false;
        for (const sub of subscriptions) {
          const member =
            members.find((m) => sub.id && m.bachsSubscriptionId === sub.id) ??
            members.find((m) => sub.customerId && m.bachsCustomerId === sub.customerId) ??
            members.find((m) => sub.email && m.email.toLowerCase() === sub.email);
          if (!member) continue;
          const idMatch = Boolean(
            (sub.id && member.bachsSubscriptionId === sub.id) ||
              (sub.customerId && member.bachsCustomerId === sub.customerId),
          );
          const grants = subscriptionGrantsAccess(sub.status ?? "");
          const needsSync =
            (sub.currentPeriodEnd && sub.currentPeriodEnd !== member.currentPeriodEnd) ||
            (sub.startedAt && !member.subscriptionStartedAt) ||
            (sub.currentPeriodStart && !member.currentPeriodStart) ||
            (sub.cancelledAt && !member.subscriptionCancelledAt) ||
            (sub.status && sub.status !== member.subscriptionStatus) ||
            sub.cancelAtPeriodEnd !== member.cancelAtPeriodEnd ||
            (sub.id && !member.bachsSubscriptionId) ||
            (sub.customerId && !member.bachsCustomerId) ||
            (grants && sub.plan && member.paidPlan !== sub.plan);
          if (!needsSync) continue;
          await updateBillingState(member.id, {
            plan: grants && sub.plan ? sub.plan : !grants && idMatch && member.paidPlan !== "free" ? "free" : undefined,
            period: grants && sub.period ? sub.period : undefined,
            bachsCustomerId: sub.customerId ?? undefined,
            bachsSubscriptionId: sub.id ?? undefined,
            subscriptionStatus: sub.status ?? undefined,
            subscriptionStartedAt: sub.startedAt ?? undefined,
            currentPeriodStart: sub.currentPeriodStart ?? undefined,
            currentPeriodEnd: sub.currentPeriodEnd ?? undefined,
            subscriptionCancelledAt: sub.cancelledAt ?? undefined,
            cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
          }).catch(() => undefined);
          changed = true;
        }
        if (changed) members = await listMembers();
      }
    } catch (error) {
      databaseError = sanitizeDbError(error);
    }
  } else if (!databaseConnected) {
    databaseError = "DATABASE_URL is not set on the server.";
  }
  const planCounts: Record<string, number> = {
    free: 0, basic: 0, creator: 0, professional: 0,
  };
  for (const member of members) {
    if (member.plan in planCounts) planCounts[member.plan] += 1;
    else planCounts[member.plan] = 1;
  }
  return NextResponse.json(
    {
      databaseConnected,
      viewerIsOwner,
      databaseError,
      checkedAt: new Date().toISOString(),
      totalMembers: members.length,
      planCounts,
      members,
      deletionFeedback,
      billing,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
