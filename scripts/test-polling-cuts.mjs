// Polling CPU/Neon cuts tests. Run: node scripts/test-polling-cuts.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  POSTS_ACTIVE_POLL_MS,
  POSTS_IDLE_POLL_MS,
  SUPPORT_POLL_MS,
  X_CREDITS_PENDING_POLL_MS,
  X_CREDITS_POLL_MS,
  postsPollDelayMs,
} from "../src/lib/polling.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };
const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const now = Date.parse("2026-12-30T12:00:00Z");
const at = (mins) => new Date(now + mins * 60_000).toISOString();

check("intervals match the approved cuts", () => {
  assert.equal(X_CREDITS_POLL_MS, 60_000); // was 8s
  assert.equal(X_CREDITS_PENDING_POLL_MS, 3_000); // purchase confirm stays fast
  assert.equal(SUPPORT_POLL_MS, 60_000); // was 30s
  assert.equal(POSTS_ACTIVE_POLL_MS, 60_000);
  assert.equal(POSTS_IDLE_POLL_MS, 5 * 60_000);
});

check("posts poll fast only around due/publishing, else 5 min", () => {
  assert.equal(postsPollDelayMs([], now), POSTS_IDLE_POLL_MS);
  assert.equal(postsPollDelayMs([{ status: "posted", scheduledAt: at(-60) }], now), POSTS_IDLE_POLL_MS);
  assert.equal(postsPollDelayMs([{ status: "scheduled", scheduledAt: at(120) }], now), POSTS_IDLE_POLL_MS);
  assert.equal(postsPollDelayMs([{ status: "scheduled", scheduledAt: at(5) }], now), POSTS_ACTIVE_POLL_MS);
  assert.equal(postsPollDelayMs([{ status: "scheduled", scheduledAt: at(-2) }], now), POSTS_ACTIVE_POLL_MS);
  assert.equal(postsPollDelayMs([{ status: "publishing", scheduledAt: at(-1) }], now), POSTS_ACTIVE_POLL_MS);
  assert.equal(postsPollDelayMs([{ status: "manual", scheduledAt: at(-30) }], now), POSTS_IDLE_POLL_MS);
  assert.equal(postsPollDelayMs([{ status: "scheduled", scheduledAt: null }], now), POSTS_IDLE_POLL_MS);
});

check("call sites use the slowed intervals, focus refresh kept", () => {
  const credits = read("../src/lib/useXCredits.ts");
  assert.ok(credits.includes("useXCredits(pollMs = X_CREDITS_POLL_MS)"));
  assert.ok(!credits.includes("8000"));
  assert.ok(credits.includes('window.addEventListener("focus", onFocus)'));
  assert.ok(credits.includes("visibilityState"));
  const billing = read("../src/app/(app)/billing/page.tsx");
  assert.ok(billing.includes("pendingPurchase ? X_CREDITS_PENDING_POLL_MS : X_CREDITS_POLL_MS"));
  const posts = read("../src/lib/usePosts.ts");
  assert.ok(posts.includes("postsPollDelayMs(serverCache)"));
  assert.ok(!posts.includes("setInterval(refresh, 60_000)"));
  assert.ok(posts.includes('window.addEventListener("focus", refresh)'));
  assert.ok(posts.includes("visibilitychange"));
  for (const rel of ["../src/app/(app)/support/page.tsx", "../src/app/admin/page.tsx"]) {
    const src = read(rel);
    assert.ok(src.includes("SUPPORT_POLL_MS"), rel);
    assert.ok(!src.includes("setInterval(onFocus, 30000)"), rel);
  }
  // GitHub 5-minute scheduler ping untouched.
  const workflow = read("../.github/workflows/publish-scheduled.yml");
  assert.ok(workflow.includes('cron: "*/5 * * * *"'));
  assert.ok(read("../src/lib/changelog.ts").includes("Lighter background refresh"));
});
console.log(`\n${passed}/3 polling cuts tests passed`);
