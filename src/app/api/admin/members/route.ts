import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  isOwnerSession,
  readSession,
} from "@/lib/server/auth";
import { isDatabaseConfigured, listMembers } from "@/lib/server/db";

/**
 * GET /api/admin/members — OWNER ONLY.
 * Everyone else gets an ordinary 404, so nothing discloses
 * that an Admin panel or member list exists.
 */
export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!isOwnerSession(session, config)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const databaseConnected = isDatabaseConfigured();
  let members: Awaited<ReturnType<typeof listMembers>> = [];
  let databaseError = false;
  if (databaseConnected) {
    try {
      members = await listMembers();
    } catch {
      databaseError = true;
    }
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
      databaseError,
      totalMembers: members.length,
      planCounts,
      members,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
