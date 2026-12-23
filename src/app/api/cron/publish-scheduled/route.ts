import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "@/lib/server/oauthShared";
import { processDueScheduledPosts } from "@/lib/server/publishScheduled";
import { createDryRunPost } from "@/lib/server/scheduled";

export const maxDuration = 300;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false; // fail closed
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  return header.length === expected.length && timingSafeEqual(header, expected);
}

async function run(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let selftestId: string | null = null;
  if (request.nextUrl.searchParams.get("selftest") === "1") {
    selftestId = await createDryRunPost();
  }
  const summary = await processDueScheduledPosts(request, 3);
  return NextResponse.json({ ok: true, selftestId, ...summary });
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
