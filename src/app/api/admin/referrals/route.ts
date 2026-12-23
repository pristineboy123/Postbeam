import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, readSession } from "@/lib/server/auth";
import {
  evaluateReferralsForInviter,
  isAdminSession,
  isDatabaseConfigured,
  listAdminReferrals,
} from "@/lib/server/db";

export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!(await isAdminSession(session, config.ownerEmail).catch(() => false))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ inviters: [], databaseConnected: false });
  }
  let inviters = await listAdminReferrals().catch(() => []);
  // Backfill: apply any qualifying reward that has not landed yet
  // (e.g. friend already paid before tracking existed).
  for (const inviter of inviters) {
    if (inviter.friends.some((f) => f.status !== "applied")) {
      await evaluateReferralsForInviter(inviter.inviterId).catch(() => null);
    }
  }
  inviters = await listAdminReferrals().catch(() => inviters);
  return NextResponse.json(
    { inviters, databaseConnected: true, checkedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
