import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  isOwnerSession,
  readSession,
} from "@/lib/server/auth";
import { getBachsAdminSummary } from "@/lib/server/bachs";
import { getDeletionFeedbackSummary, isAdminSession, isDatabaseConfigured, getBillingSummary, listMembers, sanitizeDbError, upsertMemberDetailed, type DeletionFeedbackSummary } from "@/lib/server/db";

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
      if (bachs) billing = { ...billing, ...bachs, source: "bachs" };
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
