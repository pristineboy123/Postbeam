import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { requireMember } from "@/lib/server/memberSession";
import { deleteScheduledPost, toClientPost, updateScheduledPost } from "@/lib/server/scheduled";
import type { PlatformId } from "@/lib/types";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as {
    title?: string; caption?: string; scheduledAt?: string; platforms?: PlatformId[];
  };
  const row = await updateScheduledPost(auth.memberId, id, {
    title: body.title?.trim() || undefined,
    caption: body.caption,
    scheduledAt: body.scheduledAt,
    platforms: body.platforms?.filter((p) => ["youtube", "tiktok", "instagram", "facebook", "linkedin"].includes(p)),
  }).catch(() => null);
  if (!row) return NextResponse.json({ error: "Post not found." }, { status: 404 });
  return NextResponse.json({ post: toClientPost(row) });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  const row = await deleteScheduledPost(auth.memberId, id).catch(() => null);
  if (row?.videoPathname) await del(row.videoPathname).catch(() => undefined);
  if (row?.thumbnailPathname) await del(row.thumbnailPathname).catch(() => undefined);
  return NextResponse.json({ deleted: Boolean(row) });
}
