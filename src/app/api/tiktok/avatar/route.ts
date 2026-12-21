import { NextRequest, NextResponse } from "next/server";
import { getTikTokConfig, readTikTokConnection } from "@/lib/server/tiktok";
/** Proxy TikTok avatar (CDN URLs expire / block hotlinking). */
export async function GET(request: NextRequest) {
  const config = getTikTokConfig(request);
  const connection = config.configured ? await readTikTokConnection(request, config) : null;
  const url = connection?.user.avatarUrl;
  if (!url) return NextResponse.redirect(new URL("/postbeam-logo.jpg", config.siteUrl));
  const res = await fetch(url, { cache: "no-store" }).catch(() => null);
  if (!res?.ok || !res.body) return NextResponse.redirect(new URL("/postbeam-logo.jpg", config.siteUrl));
  return new NextResponse(res.body, { headers: { "Content-Type": res.headers.get("content-type") || "image/jpeg", "Cache-Control": "private, max-age=3600" } });
}
