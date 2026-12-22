import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  publicSession,
  readSession,
} from "@/lib/server/auth";
import { upsertMember } from "@/lib/server/db";

/**
 * GET /api/auth/session
 * Who is signed in? Returns only safe display data
 * (name, email, picture, owner flag) — never tokens.
 */
export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  // Backfill: members who registered before the database
  // existed appear in Admin on their next visit.
  if (session) await upsertMember(session).catch(() => false);
  return NextResponse.json(publicSession(session, config), {
    headers: { "Cache-Control": "no-store" },
  });
}
