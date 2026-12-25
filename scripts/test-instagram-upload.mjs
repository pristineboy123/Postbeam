import assert from "node:assert";
import {
  nextResumeOffset,
  parseMaximumAcceptedOffset,
  remainingBytes,
} from "../src/lib/instagramUpload.ts";

// Pristine's exact error (25 Dec): 11 x 4MB chunks sent, Meta accepted 0.
const err =
  '{"debug_info":{"retriable":true,"type":"OffsetInvalidError","message":"Request starting offset is invalid. Maximum accepted offset: 0, offset received: 46137344"}}';
assert.equal(parseMaximumAcceptedOffset(err), 0);
assert.equal(nextResumeOffset(49_888_549, 0), 0); // resume from start, whole file in one POST
assert.equal(remainingBytes(49_888_549, 0), 49_888_549);

// Interrupted mid-file: resume from what Meta accepted.
assert.equal(parseMaximumAcceptedOffset("Maximum accepted offset: 12345, offset received: 999"), 12345);
assert.equal(nextResumeOffset(50_000, 12_345), 12_345);
assert.equal(remainingBytes(50_000, 12_345), 37_655);

// No progress possible -> null (fail, don't loop).
assert.equal(nextResumeOffset(50_000, 50_000), null);
assert.equal(nextResumeOffset(50_000, 60_000), null);
assert.equal(nextResumeOffset(50_000, null), null);
assert.equal(parseMaximumAcceptedOffset("some other error"), null);

// Any file size: single POST body is fileSize - offset, no chunk cap.
for (const size of [1, 1024, 4 * 1024 * 1024, 49_888_549, 300 * 1024 * 1024]) {
  assert.equal(remainingBytes(size, 0), size);
  assert.equal(nextResumeOffset(size, 0), size > 0 ? 0 : null);
}
console.log("All Instagram rupload offset tests passed.");
