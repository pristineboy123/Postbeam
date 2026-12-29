import { NextRequest, NextResponse } from "next/server";
import { deleteStored, openStoredStream, presignStoredGet } from "@/lib/server/storage";
import { parseStoredPath } from "@/lib/storagePath";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { requireMember } from "@/lib/server/memberSession";
import { getScheduledPost, resolveManualShare, toClientPost } from "@/lib/server/scheduled";

/**
 * Owner-only manual-share package access:
 * GET ?download=1 streams the private video to its owner;
 * POST {action:"shared"|"dismissed"} resolves it once and frees storage.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  const row = await getScheduledPost(auth.memberId, id).catch(() => null);
  if (!row || row.results.facebook?.manual !== "pending" || !row.videoPathname) {
    return NextResponse.json({ error: "Manual share package not found." }, { status: 404 });
  }
  if (request.nextUrl.searchParams.get("download") !== "1") {
    return NextResponse.json({ post: toClientPost(row) });
  }
  const safeName = (row.videoName ?? "video.mp4").replace(/[^\w.\-]+/g, "_");
  // R2: hand the owner a short-lived presigned download straight from
  // storage (no Vercel bandwidth, full speed). Blob: stream as before.
  if (parseStoredPath(row.videoPathname).provider === "r2") {
    try {
      const url = await presignStoredGet(row.videoPathname, 3600, safeName);
      return NextResponse.redirect(url, 302);
    } catch {
      return NextResponse.json({ error: "The stored video could not be found." }, { status: 404 });
    }
  }
  const stream = await openStoredStream(row.videoPathname).catch(() => null);
  if (!stream) {
    return NextResponse.json({ error: "The stored video could not be found." }, { status: 404 });
  }
  return new NextResponse(stream, {
    headers: {
      "Content-Type": row.videoType || "video/mp4",
      "Content-Disposition": `attachment; filename="${safeName}"`,
      ...(row.videoSize ? { "Content-Length": String(row.videoSize) } : {}),
      "Cache-Control": "private, no-store",
    },
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "shared" && body.action !== "dismissed") {
    return NextResponse.json({ error: "Choose shared or dismissed." }, { status: 400 });
  }
  const before = await getScheduledPost(auth.memberId, id).catch(() => null);
  if (!before) return NextResponse.json({ error: "Post not found." }, { status: 404 });
  const wasPending = before.results.facebook?.manual === "pending";
  const row = await resolveManualShare(auth.memberId, id, body.action).catch(() => null);
  if (!row) return NextResponse.json({ error: "Post not found." }, { status: 404 });
  if (wasPending) {
    await deleteStored(before.videoPathname);
    await deleteStored(before.thumbnailPathname);
  }
  return NextResponse.json({ post: toClientPost(row) });
}
