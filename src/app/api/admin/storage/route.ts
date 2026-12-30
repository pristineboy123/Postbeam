import { NextRequest, NextResponse } from "next/server";
import { getGoogleAuthConfig, isOwnerSession, readSession } from "@/lib/server/auth";
import { assertSameOrigin } from "@/lib/server/oauthShared";
import { getLastStorageCleanup, listReferencedStoredPaths } from "@/lib/server/scheduled";
import { runStorageCleanup } from "@/lib/server/storageCleanup";
import { listStoredObjects, r2Configured } from "@/lib/server/storage";

export const maxDuration = 120;

/**
 * Owner-only storage usage + orphan cleanup. Non-owners get the same
 * ordinary 404 as the rest of Admin — Admin is never disclosed.
 * GET: provider, object count, total bytes, referenced vs orphan bytes.
 * POST {dryRun?: boolean}: delete unreferenced objects older than 24h.
 * Referenced videos (scheduled posts, pending manual shares) are never
 * deleted. Defaults to a dry run; pass dryRun:false to actually delete.
 */
export async function GET(request: NextRequest) {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!isOwnerSession(session, config)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const [{ provider, objects, totalBytes, providerErrors }, referenced, lastCleanup] = await Promise.all([
      listStoredObjects(),
      listReferencedStoredPaths(),
      getLastStorageCleanup().catch(() => null),
    ]);
    const orphanBytes = objects
      .filter((o) => !referenced.has(o.storedPath))
      .reduce((s, o) => s + o.size, 0);
    return NextResponse.json(
      {
        provider,
        r2Configured: r2Configured(),
        objectCount: objects.length,
        totalBytes,
        referencedCount: objects.filter((o) => referenced.has(o.storedPath)).length,
        orphanBytes,
        freeLimitBytes: provider === "r2" ? 10 * 1024 * 1024 * 1024 : 1024 * 1024 * 1024,
        providerErrors,
        lastCleanup,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Storage usage could not be read." },
      { status: 502 },
    );
  }
}

export async function POST(request: NextRequest) {
  assertSameOrigin(request);
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!isOwnerSession(session, config)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as { dryRun?: boolean };
  try {
    const result = await runStorageCleanup({
      force: true,
      dryRun: body.dryRun !== false,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Storage cleanup failed." },
      { status: 502 },
    );
  }
}
