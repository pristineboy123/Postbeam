import { NextRequest, NextResponse } from "next/server";
/** Visitor country from Vercel edge headers, for regional pricing. */
export async function GET(request: NextRequest) {
  const country = request.headers.get("x-vercel-ip-country") || "";
  return NextResponse.json({ country }, { headers: { "Cache-Control": "private, no-store" } });
}
