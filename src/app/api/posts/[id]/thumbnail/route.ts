import { NextRequest, NextResponse } from "next/server";
import { requireMember } from "@/lib/server/memberSession";
import { getScheduledPost } from "@/lib/server/scheduled";
import { openStoredStream } from "@/lib/server/storage";

/** Owner-only cover image for a post record (kept after video auto-delete). */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireMember(request).catch(() => null);
  if (!auth) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await ctx.params;
  const row = await getScheduledPost(auth.memberId, id).catch(() => null);
  if (!row?.thumbnailPathname) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const stream = await openStoredStream(row.thumbnailPathname).catch(() => null);
  if (!stream) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(stream, {
    headers: {
      "Content-Type": row.thumbnailType || "image/jpeg",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
