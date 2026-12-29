import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { requireMember } from "@/lib/server/memberSession";
import { completeR2MultipartUpload, getR2Config } from "@/lib/server/storage";
import { ownsStoredPath, parseStoredPath } from "@/lib/storagePath";

export const maxDuration = 60;

/** Finish a direct R2 multipart upload with the parts the browser sent. */
export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as {
    pathname?: string;
    uploadId?: string;
    parts?: Array<{ partNumber?: number; etag?: string }>;
  };
  if (!body.pathname || !ownsStoredPath(body.pathname, auth.memberId) || !body.uploadId) {
    return NextResponse.json({ error: "That upload does not belong to your account." }, { status: 403 });
  }
  const parts = (body.parts ?? [])
    .filter((p) => Number.isInteger(p.partNumber) && typeof p.etag === "string" && p.etag)
    .map((p) => ({ partNumber: p.partNumber as number, etag: p.etag as string }));
  if (parts.length === 0 || parts.length > 10000) {
    return NextResponse.json({ error: "Upload parts are missing. Please try again." }, { status: 400 });
  }
  const config = getR2Config();
  if (!config) return NextResponse.json({ error: "Video storage is not configured." }, { status: 503 });
  try {
    await completeR2MultipartUpload(config, parseStoredPath(body.pathname).key, body.uploadId, parts);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Upload could not finish." },
      { status: 502 },
    );
  }
}
