import assert from "node:assert";
import {
  chooseTikTokChunkBytes,
  planTikTokChunkRanges,
  TIKTOK_MAX_CHUNK_BYTES,
  TIKTOK_MIN_CHUNK_BYTES,
} from "../src/lib/tiktokChunks.ts";

const MB = 1024 * 1024;
const sizes = [
  1,
  1024,
  3 * MB, // < 5MB
  5 * MB, // exactly 5MB
  5 * MB + 1,
  9 * MB,
  10 * MB,
  10 * MB + 1,
  19 * MB,
  20 * MB,
  41.2 * MB, // Pristine's Gold Mining file (~41.2MB)
  41_200_000,
  64 * MB,
  100 * MB,
  129 * MB,
  500 * MB,
  2 * 1024 * MB, // 2GB cap
];

for (const raw of sizes) {
  const size = Math.floor(raw);
  const chunkBytes = chooseTikTokChunkBytes(size);
  const ranges = planTikTokChunkRanges(size, chunkBytes);

  // Sum and contiguity
  assert.equal(ranges.reduce((a, r) => a + r.size, 0), size, `sum ${size}`);
  let offset = 0;
  for (const r of ranges) {
    assert.equal(r.offset, offset);
    assert.equal(r.contentRange, `bytes ${offset}-${offset + r.size - 1}/${size}`);
    offset += r.size;
  }
  // Declared total_chunk_count matches chunks actually sent
  const declared = size <= chunkBytes ? 1 : Math.floor(size / chunkBytes);
  assert.equal(ranges.length, declared, `count ${size}`);
  // Chunk-size validity
  if (size >= TIKTOK_MIN_CHUNK_BYTES) {
    assert.ok(chunkBytes >= TIKTOK_MIN_CHUNK_BYTES, `min chunk ${size}`);
  }
  assert.ok(chunkBytes <= TIKTOK_MAX_CHUNK_BYTES, `max chunk ${size}`);
  // All but last exactly chunkBytes; last within [chunkBytes, 2*chunkBytes)
  // (single-chunk files: last == whole file).
  ranges.forEach((r, i) => {
    if (i < ranges.length - 1) assert.equal(r.size, chunkBytes);
    else if (ranges.length > 1) {
      assert.ok(r.size >= chunkBytes && r.size < 2 * chunkBytes, `last ${size}: ${r.size} vs ${chunkBytes}`);
    }
  });
  console.log(
    `${(size / MB).toFixed(2)}MB -> chunk ${(chunkBytes / MB).toFixed(2)}MB x ${ranges.length} [${ranges.map((r) => (r.size / MB).toFixed(2)).join(", ")}]`,
  );
}
console.log("All TikTok chunk boundary tests passed.");
