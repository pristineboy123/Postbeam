// Storage auto-delete rules. Run: node scripts/test-storage-cleanup.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";

let passed = 0;
function check(name, fn) { fn(); passed++; console.log(`ok - ${name}`); }
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Pure orphan selector logic mirrored from storage.ts selectOrphanedObjects
// (server module imports Blob SDK, so assert source + replicate rule here).
function select(objects, referenced, now) {
  return objects.filter((o) => {
    if (referenced.has(o.storedPath)) return false;
    const key = o.storedPath.replace(/^r2:/, "");
    if (!key.startsWith("scheduled/")) return false;
    const t = Date.parse(o.uploadedAt);
    return Number.isFinite(t) && now - t > 24 * 3600 * 1000;
  });
}
const now = Date.parse("2026-12-30T12:00:00Z");
const old = "2026-12-28T12:00:00Z";
const fresh = "2026-12-30T11:00:00Z";

check("orphans: unreferenced >24h in R2 and Blob, never referenced/fresh/non-scheduled", () => {
  const objects = [
    { storedPath: "r2:scheduled/m1/old.mp4", uploadedAt: old },
    { storedPath: "scheduled/m1/legacy-old.mp4", uploadedAt: old },
    { storedPath: "r2:scheduled/m1/pending.mp4", uploadedAt: old },
    { storedPath: "r2:scheduled/m1/thumb-1-thumbnail.jpg", uploadedAt: old },
    { storedPath: "r2:scheduled/m1/fresh.mp4", uploadedAt: fresh },
    { storedPath: "other/old.mp4", uploadedAt: old },
  ];
  const referenced = new Set(["r2:scheduled/m1/pending.mp4", "r2:scheduled/m1/thumb-1-thumbnail.jpg"]);
  assert.deepEqual(select(objects, referenced, now).map((o) => o.storedPath),
    ["r2:scheduled/m1/old.mp4", "scheduled/m1/legacy-old.mp4"]);
});

check("both providers listed independently, errors reported not fatal", () => {
  const s = read("src/lib/server/storage.ts");
  assert.match(s, /listR2Objects/); assert.match(s, /listBlobObjects/);
  assert.match(s, /providerErrors/); assert.match(s, /selectOrphanedObjects/);
});

check("keep guard: video only live/retry/manual, thumbnail always for history", () => {
  const s = read("src/lib/server/scheduled.ts");
  assert.match(s, /status IN \('scheduled', 'publishing', 'manual'\)/);
  assert.match(s, /status = 'failed' AND attempts < 5/);
  assert.match(s, /THEN video_pathname ELSE NULL END AS video_pathname,\s+thumbnail_pathname/);
});

check("terminal sweep detaches video only, record + cover stay", () => {
  const s = read("src/lib/server/scheduled.ts");
  assert.match(s, /claimTerminalStoredPaths/);
  assert.match(s, /status = 'posted' OR \(status = 'failed' AND attempts >= 5\)/);
  assert.doesNotMatch(s, /SET video_pathname = NULL, thumbnail_pathname = NULL/);
  assert.match(s, /coverUrl: row\.thumbnailPathname/);
});

check("final failure deletes video, retry keeps it", () => {
  const s = read("src/lib/server/publishScheduled.ts");
  assert.match(s, /finalFailure = attempts >= MAX_ATTEMPTS/);
  assert.match(s, /clearVideo: finalFailure/);
  assert.doesNotMatch(s, /deleteStored\(post\.thumbnailPathname\)/);
});

check("ping sweep throttled 6h, background", () => {
  assert.match(read("src/app/api/cron/ping/route.ts"), /runStorageSweep/);
  assert.match(read("src/lib/server/storageCleanup.ts"), /tryAcquireStorageCleanupSlot\(6\)/);
  assert.match(read("src/lib/server/scheduled.ts"), /make_interval\(hours =>/);
});

check("history UI: cover shown, results links, manual download only when pending", () => {
  const ui = read("src/components/ui.tsx");
  assert.match(ui, /post\.coverUrl/);
  assert.match(ui, /isManualPending\(post\) && <FacebookManualShare/);
  assert.match(ui, /PublishResultsList/);
  assert.match(read("src/app/(app)/calendar/page.tsx"), /post\.coverUrl/);
});

console.log(`\n${passed}/7 storage-cleanup tests passed`);
