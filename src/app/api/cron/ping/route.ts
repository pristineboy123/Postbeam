import { NextRequest, NextResponse } from "next/server";
import { processDueScheduledPosts } from "@/lib/server/publishScheduled";
import { hasDuePosts, tryAcquireSchedulerSlot } from "@/lib/server/scheduled";

export const maxDuration = 300;

// Public due-only trigger: it can only publish posts whose scheduled time has
// already arrived (never early), claims are atomic, and a DB cooldown caps
// runs to about once a minute. The secret-protected endpoint remains
// /api/cron/publish-scheduled for Vercel Cron / external cron services.
async function run(request: NextRequest) {
  if (!(await hasDuePosts().catch(() => false))) {
    return NextResponse.json({ ok: true, claimed: 0 });
  }
  if (!(await tryAcquireSchedulerSlot(45).catch(() => false))) {
    return NextResponse.json({ ok: true, skipped: "cooldown" });
  }
  const summary = await processDueScheduledPosts(request, 3);
  return NextResponse.json({ ok: true, ...summary });
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
