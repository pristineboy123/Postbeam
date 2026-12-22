import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleAuthConfig,
  publicSession,
  readSession,
} from "@/lib/server/auth";
import { upsertMemberDetailed } from "@/lib/server/db";

export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  const saved = session
    ? await upsertMemberDetailed(session)
    : { ok: false, error: null };
  return NextResponse.json(
    { ...publicSession(session, config), memberSaved: saved.ok, memberError: saved.error },
    {
    headers: { "Cache-Control": "no-store" },
  });
}
