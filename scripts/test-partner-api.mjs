// CutX partner API tests. Run: node scripts/test-partner-api.mjs
import assert from "node:assert";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  hashSecret, newSecret, scopeAllowed, validScopes, verifyWebhookSignature,
  PARTNER_SCOPES, partnerPostStatus, validCallbackUrl,
} from "../src/lib/partnerApiShared.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

check("secrets are prefixed, unique, stored hashed only", () => {
  const a = newSecret("pbp"), b = newSecret("pbp");
  assert.ok(a.startsWith("pbp_") && a !== b && a.length > 40);
  assert.equal(hashSecret(a), createHash("sha256").update(a).digest("hex"));
  assert.ok(!hashSecret(a).includes(a));
});
check("scopes default to all, filter unknown, gate correctly", () => {
  assert.deepEqual(validScopes(undefined), [...PARTNER_SCOPES]);
  assert.deepEqual(validScopes(["posts:read", "bogus", "posts:read"]), ["posts:read"]);
  assert.ok(scopeAllowed(["posts:read"], "posts:read"));
  assert.ok(!scopeAllowed(["posts:read"], "posts:publish"));
});
check("webhook signature verifies HMAC and rejects tampering", () => {
  const body = JSON.stringify({ event: "post.status", postId: "api_1" });
  const sig = createHmac("sha256", "secret").update(body).digest("hex");
  assert.ok(verifyWebhookSignature("secret", body, `sha256=${sig}`));
  assert.ok(!verifyWebhookSignature("secret", body + "x", sig));
});
check("callback URL must be https", () => {
  assert.ok(validCallbackUrl("https://cutx.example/hook"));
  assert.equal(validCallbackUrl("http://cutx.example/hook"), null);
  assert.equal(validCallbackUrl("not a url"), null);
});
check("status payload: draft, manual share, partial, ownership fields", () => {
  const base = {
    id: "api_1", memberId: "m1", title: "T", caption: "C", firstComment: null,
    platforms: ["youtube", "facebook"], scheduledAt: "2026-12-31T08:00:00.000Z",
    videoPathname: null, videoName: null, videoSize: null, videoType: null,
    thumbnailPathname: null, thumbnailName: null, thumbnailSize: null, thumbnailType: null,
    tiktokOptions: null, youtubeOptions: null, attempts: 1,
    facebookDestination: "profile", manualExpiresAt: null, error: null,
    createdAt: "2026-12-30T00:00:00.000Z", publishedAt: null,
  };
  assert.equal(partnerPostStatus({ ...base, status: "draft", results: {} }), "draft");
  assert.equal(partnerPostStatus({ ...base, status: "manual", results: {
    youtube: { ok: true, url: "https://youtu.be/x", at: "t" },
    facebook: { ok: false, manual: "pending", at: "t" },
  }}), "ready_to_share");
  assert.equal(partnerPostStatus({ ...base, status: "posted", results: {
    youtube: { ok: true, url: "https://youtu.be/x", at: "t" },
    tiktok: { ok: false, error: "audit", at: "t" },
  }}), "partially_posted");
  assert.equal(partnerPostStatus({ ...base, status: "posted", results: {
    youtube: { ok: true, url: "https://youtu.be/x", at: "t" },
  }}), "posted");
});
check("auth requires both keys, scopes, rate limit, blocked check", () => {
  const src = read("../src/lib/server/partnerApi.ts");
  for (const s of ["x-postbeam-partner-key", "insufficient_scope", "rate_limited",
    "account_suspended", "key_hash", "token_hash", "revoked_at IS NULL",
    "api_idempotency", "used_at IS NULL", "expires_at > now()"]) {
    assert.ok(src.includes(s), s);
  }
  assert.ok(!src.includes("console.log"), "never log keys");
});
check("draft/publish reuse scheduler, ownership-scoped, idempotent state", () => {
  const drafts = read("../src/app/api/v1/drafts/route.ts");
  const publish = read("../src/app/api/v1/drafts/[id]/publish/route.ts");
  const status = read("../src/app/api/v1/posts/[id]/route.ts");
  assert.ok(drafts.includes('status: "draft"') && drafts.includes("idempotentReplay"));
  assert.ok(publish.includes("publishDraftPost") && publish.includes("alreadyPublished"));
  assert.ok(publish.includes("upgrade_required") && publish.includes("connection_missing"));
  assert.ok(publish.includes("facebook_choose_page") && publish.includes("processDueScheduledPosts"));
  assert.ok(status.includes("getScheduledPost(auth.auth.memberId, id)"));
});
check("admin owner-only 404, profile revoke, docs + changelog present", () => {
  const admin = read("../src/app/api/admin/partners/route.ts");
  assert.ok(admin.includes("isOwnerSession") && admin.includes("status: 404"));
  assert.ok(read("../src/app/(app)/profile/page.tsx").includes("Connected apps"));
  assert.ok(read("../src/app/(marketing)/developers/page.tsx").includes("CutX"));
  assert.ok(read("../src/lib/changelog.ts").includes("CutX partner API"));
  assert.ok(read("../src/lib/bot.ts").includes('"cutx"'));
});
console.log(`\n${passed} passed`);
