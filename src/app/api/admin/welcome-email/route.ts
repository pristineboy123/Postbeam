import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, isOwnerSession, readSession } from "@/lib/server/auth";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { sendWelcomeEmailBacklog, welcomeEmailBacklog } from "@/lib/server/db";

export const maxDuration = 120;

/**
 * Owner-only welcome-email backlog. Non-owners get the ordinary Admin
 * 404. GET = dry-run counts (configured / sent / pending, no addresses).
 * POST {dryRun?: boolean} defaults to dry run; dryRun:false sends to
 * every existing unblocked member who has not had the welcome email,
 * exactly once each (claim flag + provider idempotency key).
 */
export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!isOwnerSession(session, config)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const backlog = await welcomeEmailBacklog();
  return NextResponse.json(backlog, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!isOwnerSession(session, config)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as { dryRun?: boolean };
  if (body.dryRun !== false) {
    const backlog = await welcomeEmailBacklog();
    return NextResponse.json(
      { dryRun: true, ...backlog },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const result = await sendWelcomeEmailBacklog();
  const backlog = await welcomeEmailBacklog();
  return NextResponse.json(
    { dryRun: false, ...result, pendingAfter: backlog.pending },
    { headers: { "Cache-Control": "no-store" } },
  );
}
