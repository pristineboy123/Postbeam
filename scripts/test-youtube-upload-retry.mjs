// Unit tests: YouTube resumable chunk retry/resume (the 443MB "terminated" fix).
// Run: node scripts/test-youtube-upload-retry.mjs
import assert from "node:assert";
import {
  describeFetchFailure,
  isRetryableYouTubeError,
  uploadChunk,
  YouTubeApiError,
} from "../src/lib/server/youtube.ts";

let passed = 0;
async function check(name, fn) { await fn(); passed++; console.log(`ok - ${name}`); }

const session = {
  sessionUrl: "https://upload.example/session",
  totalBytes: 16,
  fileType: "video/mp4",
  privacyStatus: "public",
  startedAt: new Date().toISOString(),
};
const chunk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;

function res308(received) {
  return new Response(null, {
    status: 308,
    headers: received > 0 ? { range: `bytes=0-${received - 1}` } : {},
  });
}

await check("dropped connection resumes from Google's offset, sends only the tail", async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(init.headers["Content-Range"]);
    if (calls.length === 1) throw new TypeError("terminated");
    if (init.headers["Content-Range"] === "bytes */16") return res308(4);
    return res308(8);
  };
  const result = await uploadChunk("tok", session, chunk, 0);
  assert.deepEqual(result, { complete: false, receivedBytes: 8 });
  assert.deepEqual(calls, ["bytes 0-7/16", "bytes */16", "bytes 4-7/16"]);
});

await check("Google 503 on final chunk retries and completes", async () => {
  let n = 0;
  globalThis.fetch = async (url, init) => {
    n += 1;
    if (n === 1) {
      return new Response(JSON.stringify({ error: { message: "backend error" } }), { status: 503 });
    }
    if (init.headers["Content-Range"] === "bytes */16") return res308(8);
    return new Response(
      JSON.stringify({ id: "abc123", status: { privacyStatus: "public", uploadStatus: "uploaded" } }),
      { status: 200 },
    );
  };
  const result = await uploadChunk("tok", session, chunk, 8);
  assert.equal(result.complete, true);
  assert.equal(result.video.id, "abc123");
});

await check("partial accept sends the missing tail in the same call", async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(init.headers["Content-Range"]);
    return res308(calls.length === 1 ? 4 : 8);
  };
  const result = await uploadChunk("tok", session, chunk, 0);
  assert.deepEqual(result, { complete: false, receivedBytes: 8 });
  assert.deepEqual(calls, ["bytes 0-7/16", "bytes 4-7/16"]);
});

await check("non-retryable Google refusal surfaces exact message, no retry", async () => {
  let n = 0;
  globalThis.fetch = async () => {
    n += 1;
    return new Response(JSON.stringify({ error: { message: "invalid video" } }), { status: 400 });
  };
  await assert.rejects(
    () => uploadChunk("tok", session, chunk, 0),
    (e) => e instanceof YouTubeApiError && e.message === "invalid video" && e.httpStatus === 400,
  );
  assert.equal(n, 1);
});

await check("terminated is described in plain English and retryable", async () => {
  assert.match(describeFetchFailure(new TypeError("terminated")), /connection dropped \(terminated\)/);
  assert.equal(isRetryableYouTubeError(new TypeError("terminated")), true);
  assert.equal(
    isRetryableYouTubeError(new YouTubeApiError("nope", 502, "x", { httpStatus: 400 })),
    false,
  );
});

console.log(`\n${passed}/5 passed`);

// --- Status aggregation: successes/manual-pending must never show Failed ---
import { derivePostStatus, isPartialResult } from "../src/lib/postStatus.ts";
const at = new Date().toISOString();
await check("Pristine's post: YT+IG ok, TikTok failed, FB manual pending, stored failed -> Ready to share, partial", async () => {
  const results = {
    youtube: { ok: true, url: "https://www.youtube.com/watch?v=3R6cMG5M6JM", at },
    instagram: { ok: true, url: "https://www.instagram.com/reel/x/", at },
    tiktok: { ok: false, error: "TikTok audit pending", at },
    facebook: { ok: false, manual: "pending", at },
  };
  assert.equal(derivePostStatus("failed", results), "manual");
  assert.equal(derivePostStatus("publishing", results), "manual");
  assert.equal(isPartialResult(results), true);
});
await check("some ok + some failed, stored failed (retry pending) -> posted + partial", async () => {
  const results = { youtube: { ok: true, at }, tiktok: { ok: false, error: "x", at } };
  assert.equal(derivePostStatus("failed", results), "posted");
  assert.equal(isPartialResult(results), true);
});
await check("nothing ok -> honest Failed; manual stored status survives mapping", async () => {
  assert.equal(derivePostStatus("failed", { youtube: { ok: false, error: "terminated", at } }), "failed");
  assert.equal(derivePostStatus("manual", {}), "manual");
  assert.equal(derivePostStatus("scheduled", {}), "scheduled");
});
console.log(`\n${passed} passed total`);
