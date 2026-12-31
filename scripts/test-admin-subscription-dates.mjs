// Admin subscription dates: Bachs parsing + list labels + wiring.
// Run: node scripts/test-admin-subscription-dates.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  memberPlanDateLabel,
  normalizeDateValue,
  parseBachsSubscription,
  subscriptionIsCancelled,
} from "../src/lib/subscriptionDates.ts";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}
const fmt = (iso) => iso.slice(0, 10);

check("Bachs subscription dates parse (ISO, epoch, nested, sku)", () => {
  const sub = parseBachsSubscription({
    id: "sub_123",
    customer: { id: "cus_1", email: "Eazy@Example.com" },
    status: "active",
    created_at: "2026-12-31T00:00:00Z",
    current_period_start: 1798675200,
    current_period_end: "2027-01-30T00:00:00Z",
    cancel_at_period_end: false,
    metadata: { sku: "creator-monthly" },
  });
  assert.equal(sub.id, "sub_123");
  assert.equal(sub.email, "eazy@example.com");
  assert.equal(sub.plan, "creator");
  assert.equal(sub.period, "monthly");
  assert.equal(sub.currentPeriodEnd, "2027-01-30T00:00:00.000Z");
  assert.ok(sub.startedAt);
  assert.equal(normalizeDateValue("not-a-date"), null);
  assert.equal(normalizeDateValue(null), null);
});

check("cancelled subscription keeps access-end date", () => {
  const sub = parseBachsSubscription({
    subscription: {
      id: "sub_9",
      status: "canceled",
      current_period_end: "2027-02-01T00:00:00Z",
      canceled_at: "2027-01-15T00:00:00Z",
    },
  });
  assert.equal(sub.cancelAtPeriodEnd, true);
  assert.equal(sub.cancelledAt, "2027-01-15T00:00:00.000Z");
  assert.equal(subscriptionIsCancelled({ cancelAtPeriodEnd: true }), true);
});

check("list labels: paid renews/ends, granted, referral, free —, owner", () => {
  assert.equal(
    memberPlanDateLabel({ planSource: "paid", currentPeriodEnd: "2027-01-30T00:00:00Z" }, fmt),
    "Renews 2027-01-30",
  );
  assert.equal(
    memberPlanDateLabel(
      { planSource: "paid", currentPeriodEnd: "2027-01-30T00:00:00Z", cancelAtPeriodEnd: true },
      fmt,
    ),
    "Ends 2027-01-30",
  );
  assert.equal(
    memberPlanDateLabel({ planSource: "granted", grantUntil: "2027-01-07T00:00:00Z" }, fmt),
    "Granted until 2027-01-07",
  );
  assert.equal(memberPlanDateLabel({ planSource: "granted", grantUntil: null }, fmt), "Granted · no expiry");
  assert.equal(
    memberPlanDateLabel({ planSource: "referral", rewardUntil: "2027-01-20T00:00:00Z" }, fmt),
    "Referral until 2027-01-20",
  );
  assert.equal(memberPlanDateLabel({ planSource: "free" }, fmt), "—");
  assert.equal(memberPlanDateLabel({ planSource: "owner" }, fmt), "No expiry");
  assert.equal(memberPlanDateLabel({ planSource: "paid", currentPeriodEnd: null }, fmt), "Renewal date —");
});

check("wiring: DB columns, Admin sync, UI rows, changelog", () => {
  const db = readFileSync(new URL("../src/lib/server/db.ts", import.meta.url), "utf8");
  const route = readFileSync(new URL("../src/app/api/admin/members/route.ts", import.meta.url), "utf8");
  const admin = readFileSync(new URL("../src/app/admin/page.tsx", import.meta.url), "utf8");
  const webhook = readFileSync(new URL("../src/app/api/bachs/webhook/route.ts", import.meta.url), "utf8");
  const changelog = readFileSync(new URL("../src/lib/changelog.ts", import.meta.url), "utf8");
  for (const col of ["subscription_started_at", "current_period_start", "subscription_cancelled_at", "current_period_end"]) {
    assert.ok(db.includes(col), `db ${col}`);
  }
  assert.ok(route.includes("subscriptions") && route.includes("updateBillingState"), "admin backfill sync");
  for (const label of ["Subscription start", "Current period ends", "Next billing / renewal", "Cancelled — access ends", "Granted until", "Referral until", "memberPlanDateLabel"]) {
    assert.ok(admin.includes(label), `admin ${label}`);
  }
  assert.ok(webhook.includes("parseBachsSubscription"), "webhook dates");
  assert.ok(changelog.includes("Subscription dates in Admin"), "changelog");
});

console.log(`\n${passed}/4 passed`);
