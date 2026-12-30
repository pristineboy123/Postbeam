import { NextRequest, NextResponse } from "next/server";
import { authenticatePartner } from "@/lib/server/partnerApi";
import { apiError, postStatusPayload } from "@/lib/server/partnerHttp";
import { getScheduledPost } from "@/lib/server/scheduled";

export const maxDuration = 60;

/** Publishing status for a draft/post: per-platform links, errors, manual share. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticatePartner(request, "posts:read");
  if (!auth.ok) return apiError(auth.status, auth.code, auth.error);
  const { id } = await params;
  const row = await getScheduledPost(auth.auth.memberId, id).catch(() => null);
  if (!row) return apiError(404, "post_not_found", "That post does not belong to this member.");
  return NextResponse.json({ post: postStatusPayload(row) });
}
