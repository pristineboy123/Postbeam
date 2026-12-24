import { NextRequest, NextResponse } from "next/server";
import { getInstagramConfig } from "@/lib/server/instagram";

// Legacy route. Meta Unified Login returns to /api/auth/meta/callback,
// which distinguishes Instagram intent via the OAuth state suffix.
export async function GET(request: NextRequest) {
  const config = getInstagramConfig(request);
  return NextResponse.redirect(new URL("/accounts?instagram=error", config.siteUrl));
}
