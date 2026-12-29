// Unit tests: R2 storage path encoding, multipart planning, SigV4 presign.
// Run: node scripts/test-storage-r2.mjs
import assert from "node:assert";
import {
  encodeStoredPath,
  isThumbnailStoredPath,
  ownsStoredPath,
  parseStoredPath,
  planUploadParts,
} from "../src/lib/storagePath.ts";
import { presignR2Url, r2ObjectUrl } from "../src/lib/server/r2Sign.ts";

let passed = 0;
function check(name, fn) { fn(); passed++; console.log(`ok - ${name}`); }

check("legacy Blob pathname stays Blob (manual package untouched)", () => {
  assert.deepEqual(parseStoredPath("scheduled/m1/manual-1-video.mp4"), {
    provider: "blob",
    key: "scheduled/m1/manual-1-video.mp4",
  });
});
check("r2: prefix round-trips", () => {
  const stored = encodeStoredPath("r2", "scheduled/m1/123-video.mp4");
  assert.equal(stored, "r2:scheduled/m1/123-video.mp4");
  assert.deepEqual(parseStoredPath(stored), { provider: "r2", key: "scheduled/m1/123-video.mp4" });
  assert.equal(encodeStoredPath("blob", "scheduled/m1/a.mp4"), "scheduled/m1/a.mp4");
});
check("ownership check works for both providers, rejects others", () => {
  assert.equal(ownsStoredPath("r2:scheduled/m1/a.mp4", "m1"), true);
  assert.equal(ownsStoredPath("scheduled/m1/a.mp4", "m1"), true);
  assert.equal(ownsStoredPath("r2:scheduled/m2/a.mp4", "m1"), false);
  assert.equal(ownsStoredPath(null, "m1"), false);
  assert.equal(isThumbnailStoredPath("r2:scheduled/m1/thumb-1-thumbnail.jpg", "m1"), true);
  assert.equal(isThumbnailStoredPath("r2:scheduled/m1/video.mp4", "m1"), false);
});
check("443MB multipart plan: 16MB parts, remainder last, exact total", () => {
  const size = Math.round(443.3 * 1024 * 1024);
  const parts = planUploadParts(size);
  assert.equal(parts.reduce((s, p) => s + p.size, 0), size);
  assert.ok(parts.slice(0, -1).every((p) => p.size === 16 * 1024 * 1024));
  assert.ok(parts.at(-1).size > 5 * 1024 * 1024 || parts.length === 1);
  assert.deepEqual(parts.map((p) => p.partNumber), parts.map((_, i) => i + 1));
  let offset = 0;
  for (const p of parts) { assert.equal(p.offset, offset); offset += p.size; }
});
check("2GB plan stays under S3 10000-part limit", () => {
  assert.ok(planUploadParts(2 * 1024 * 1024 * 1024).length < 10000);
  assert.deepEqual(planUploadParts(0), []);
});
check("R2 object URL encodes key segments, keeps slashes", () => {
  const config = { accountId: "acct123", accessKeyId: "AK", secretAccessKey: "SK", bucket: "postbeam-videos" };
  assert.equal(
    r2ObjectUrl(config, "scheduled/m1/my video (1).mp4"),
    "https://acct123.r2.cloudflarestorage.com/postbeam-videos/scheduled/m1/my%20video%20%281%29.mp4",
  );
  assert.equal(r2ObjectUrl(config, ""), "https://acct123.r2.cloudflarestorage.com/postbeam-videos");
});
check("presigned PUT carries SigV4 query + part params, no secret", () => {
  const config = { accountId: "acct123", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret-value", bucket: "postbeam-videos" };
  const url = presignR2Url(config, "PUT", "scheduled/m1/a.mp4", 3600, { partNumber: "3", uploadId: "up-1" });
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
  assert.match(parsed.searchParams.get("X-Amz-Credential"), /^AKIDEXAMPLE\/\d{8}\/auto\/s3\/aws4_request$/);
  assert.equal(parsed.searchParams.get("X-Amz-Expires"), "3600");
  assert.equal(parsed.searchParams.get("partNumber"), "3");
  assert.match(parsed.searchParams.get("X-Amz-Signature"), /^[0-9a-f]{64}$/);
  assert.ok(!url.includes("secret-value"));
});
check("presigned GET download disposition is signed in", () => {
  const config = { accountId: "a", accessKeyId: "AK", secretAccessKey: "SK", bucket: "postbeam-videos" };
  const url = presignR2Url(config, "GET", "scheduled/m1/a.mp4", 3600, {
    "response-content-disposition": 'attachment; filename="a.mp4"',
  });
  assert.ok(url.includes("response-content-disposition=attachment%3B%20filename%3D%22a.mp4%22"));
});

console.log(`\n${passed}/8 storage tests passed`);
