import { NextRequest, NextResponse, after } from "next/server";
import { processDueScheduledPosts } from "@/lib/server/publishScheduled";
import { hasDuePosts, tryAcquireSchedulerSlot } from "@/lib/server/scheduled";
import { processConnectNudges } from "@/lib/server/db";
import { runStorageCleanup } from "@/lib/server/storageCleanup";
import { processApiWebhooks } from "@/lib/server/partnerApi";

export const maxDuration = 300;

// Connect-nudge emails piggyback this existing ping (GitHub timer /
// opportunistic calls) instead of adding new polling: the pass is
// dormant with no DB query until RESEND_API_KEY is set, throttles
// itself to hourly, and runs in the background so the ping response
// and scheduled publishing are never delayed by it.
async function runConnectNudges() {
  await processConnectNudges().catch(() => undefined);
}

// Storage auto-delete sweep piggybacks the same ping: DB-throttled to
// once per 6 hours, background only, never delays publishing.
async function runStorageSweep() {
  await runStorageCleanup().catch(() => undefined);
}

// Public due-only trigger: it can only publish posts whose scheduled time has
// already arrived (never early), claims are atomic, and a DB cooldown caps
// runs to about once a minute. The secret-protected endpoint remains
// /api/cron/publish-scheduled for Vercel Cron / external cron services.
async function run(request: NextRequest) {
  if (!(await hasDuePosts().catch(() => false))) {
    after(async () => { await Promise.allSettled([runConnectNudges(), runStorageSweep(), processApiWebhooks().catch(() => 0)]); });
    return NextResponse.json({ ok: true, claimed: 0 });
  }
  if (!(await tryAcquireSchedulerSlot(45).catch(() => false))) {
    after(async () => { await Promise.allSettled([runConnectNudges(), runStorageSweep(), processApiWebhooks().catch(() => 0)]); });
    return NextResponse.json({ ok: true, skipped: "cooldown" });
  }
  if (request.nextUrl.searchParams.get("wait") === "1") {
    const summary = await processDueScheduledPosts(request, 3);
    await Promise.allSettled([runConnectNudges(), runStorageSweep(), processApiWebhooks().catch(() => 0)]);
    return NextResponse.json({ ok: true, ...summary });
  }
  // Publish in the background after responding: a large multi-platform
  // video takes minutes, and the pinger hanging up (its old 50s timeout)
  // must not abort the publish halfway. after() keeps the function alive
  // up to maxDuration on Vercel.
  after(async () => {
    await Promise.allSettled([
      processDueScheduledPosts(request, 3),
      runConnectNudges(),
      runStorageSweep(),
      processApiWebhooks().catch(() => 0),
    ]);
  });
  return NextResponse.json({ ok: true, started: true });
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
