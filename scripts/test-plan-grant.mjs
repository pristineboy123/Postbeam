// Unit tests for owner plan grants: expiry, precedence, extension.
// Run: node scripts/test-plan-grant.mjs
import assert from "node:assert";
import {
  computeGrantExpiry,
  grantCountdown,
  grantIsActive,
  resolveEffectivePlan,
} from "../src/lib/planGrant.ts";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const now = Date.parse("2026-12-28T12:00:00Z");
const day = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();

check("grant raises effective plan while live, expires back to paid", () => {
  const live = resolveEffectivePlan({
    paidPlan: "basic", grantedPlan: "professional", grantUntil: iso(now + 7 * day), now,
  });
  assert.equal(live.plan, "professional");
  assert.equal(live.source, "granted");
  assert.equal(live.until, iso(now + 7 * day));
  const expired = resolveEffectivePlan({
    paidPlan: "basic", grantedPlan: "professional", grantUntil: iso(now - day), now,
  });
  assert.equal(expired.plan, "basic");
  assert.equal(expired.source, "paid");
  const expiredFree = resolveEffectivePlan({
    paidPlan: "free", grantedPlan: "creator", grantUntil: iso(now - 1), now,
  });
  assert.equal(expiredFree.plan, "free");
  assert.equal(expiredFree.source, "free");
});

check("permanent grant never expires; no grant means paid/free", () => {
  assert.equal(grantIsActive("creator", null, now + 10000 * day), true);
  const r = resolveEffectivePlan({ paidPlan: "free", grantedPlan: "creator", grantUntil: null, now });
  assert.deepEqual(r, { plan: "creator", source: "granted", until: null });
  assert.equal(resolveEffectivePlan({ paidPlan: "creator", now }).source, "paid");
  assert.equal(resolveEffectivePlan({ paidPlan: "free", now }).source, "free");
});

check("grant never lowers below paid; paid wins source on tie", () => {
  const lower = resolveEffectivePlan({
    paidPlan: "professional", grantedPlan: "basic", grantUntil: iso(now + day), now,
  });
  assert.equal(lower.plan, "professional");
  assert.equal(lower.source, "paid");
  const tie = resolveEffectivePlan({
    paidPlan: "creator", grantedPlan: "creator", grantUntil: iso(now + day), now,
  });
  assert.equal(tie.source, "paid");
});

check("highest of paid, referral reward and grant wins", () => {
  const rewardWins = resolveEffectivePlan({
    paidPlan: "free", rewardPlan: "creator", rewardUntil: iso(now + day),
    grantedPlan: "basic", grantUntil: iso(now + day), now,
  });
  assert.equal(rewardWins.plan, "creator");
  assert.equal(rewardWins.source, "referral");
  const grantWins = resolveEffectivePlan({
    paidPlan: "free", rewardPlan: "basic", rewardUntil: iso(now + day),
    grantedPlan: "professional", grantUntil: iso(now + day), now,
  });
  assert.equal(grantWins.plan, "professional");
  assert.equal(grantWins.source, "granted");
  const expiredReward = resolveEffectivePlan({
    paidPlan: "free", rewardPlan: "professional", rewardUntil: iso(now - day),
    grantedPlan: "basic", grantUntil: iso(now + day), now,
  });
  assert.equal(expiredReward.plan, "basic");
  assert.equal(expiredReward.source, "granted");
});

check("owner always Pro from owner source", () => {
  const r = resolveEffectivePlan({ paidPlan: "free", isOwner: true, now });
  assert.deepEqual(r, { plan: "professional", source: "owner", until: null });
});

check("duration presets compute expiry from today", () => {
  assert.equal(computeGrantExpiry({ durationDays: 7, now }).until, iso(now + 7 * day));
  assert.equal(computeGrantExpiry({ durationDays: 14, now }).until, iso(now + 14 * day));
  assert.equal(computeGrantExpiry({ durationDays: 30, now }).until, iso(now + 30 * day));
  assert.equal(computeGrantExpiry({ durationDays: 365, now }).until, iso(now + 365 * day));
  assert.deepEqual(computeGrantExpiry({ permanent: true, now }), { ok: true, until: null, error: null });
});

check("extend adds to current expiry, not today", () => {
  const current = iso(now + 10 * day);
  assert.equal(
    computeGrantExpiry({ durationDays: 7, extendFrom: current, now }).until,
    iso(now + 17 * day),
  );
  // Expired current grant: extension starts from today.
  assert.equal(
    computeGrantExpiry({ durationDays: 7, extendFrom: iso(now - day), now }).until,
    iso(now + 7 * day),
  );
});

check("custom date must be future and sane; bad durations rejected", () => {
  assert.equal(computeGrantExpiry({ expiresAt: iso(now + 45 * day), now }).until, iso(now + 45 * day));
  assert.equal(computeGrantExpiry({ expiresAt: iso(now - day), now }).ok, false);
  assert.equal(computeGrantExpiry({ expiresAt: "not-a-date", now }).ok, false);
  assert.equal(computeGrantExpiry({ durationDays: 0, now }).ok, false);
  assert.equal(computeGrantExpiry({ durationDays: -5, now }).ok, false);
  assert.equal(computeGrantExpiry({ durationDays: 1.5, now }).ok, false);
  assert.equal(computeGrantExpiry({ durationDays: 99999, now }).ok, false);
  assert.equal(computeGrantExpiry({ now }).ok, false);
});

check("countdown wording", () => {
  assert.equal(grantCountdown(null, now), "no expiry");
  assert.equal(grantCountdown(iso(now - day), now), "expired");
  assert.equal(grantCountdown(iso(now + day), now), "1 day left");
  assert.equal(grantCountdown(iso(now + 6 * day), now), "6 days left");
  assert.equal(grantCountdown(iso(now + 60 * day), now), "about 2 months left");
});

check("NGN prepaid pass grants plan until expiry, then falls back", () => {
  const live = resolveEffectivePlan({ paidPlan: "free", prepaidPlan: "creator", prepaidUntil: iso(now + 30 * day), now });
  assert.equal(live.plan, "creator"); assert.equal(live.source, "prepaid");
  const expired = resolveEffectivePlan({ paidPlan: "free", prepaidPlan: "creator", prepaidUntil: iso(now - day), now });
  assert.equal(expired.plan, "free"); assert.equal(expired.source, "free");
  const underPaid = resolveEffectivePlan({ paidPlan: "professional", prepaidPlan: "basic", prepaidUntil: iso(now + day), now });
  assert.equal(underPaid.plan, "professional"); assert.equal(underPaid.source, "paid");
});

console.log(`\n${passed} plan-grant checks passed`);
