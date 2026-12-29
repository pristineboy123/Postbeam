import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { requireMember } from "@/lib/server/memberSession";
import { abortR2MultipartUpload, getR2Config } from "@/lib/server/storage";
import { ownsStoredPath, parseStoredPath } from "@/lib/storagePath";

/** Abort a failed R2 multipart upload so its parts never bill storage. */
export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const auth = await requireMember(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as {
    pathname?: string; uploadId?: string;
  };
  if (body.pathname && body.uploadId && ownsStoredPath(body.pathname, auth.memberId)) {
    const config = getR2Config();
    if (config) {
      await abortR2MultipartUpload(config, parseStoredPath(body.pathname).key, body.uploadId);
    }
  }
  return NextResponse.json({ ok: true });
}
