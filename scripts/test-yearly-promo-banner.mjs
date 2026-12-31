import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hasYearlySubscription, shouldShowYearlyPromo } from "../src/lib/yearlyPromo.ts";

const landing = readFileSync("src/app/(marketing)/page.tsx", "utf8");
const dashboard = readFileSync("src/app/(app)/dashboard/page.tsx", "utf8");
const banner = readFileSync("src/components/YearlyPromoBanner.tsx", "utf8");
const billing = readFileSync("src/app/(app)/billing/page.tsx", "utf8");
const changelog = readFileSync("src/lib/changelog.ts", "utf8");

assert.match(banner, /Save 40% when you pay yearly/);
assert.match(banner, /from-blue-700 via-blue-600 to-sky-500/);
assert.doesNotMatch(banner, /twelve months of credits/);
assert.match(banner, /\/billing\?period=yearly/);
// Phone-only compact horizontal layout; desktop (sm:) keeps original size.
assert.match(banner, /flex items-center gap-3 p-3 sm:gap-7 sm:p-8/);
assert.match(banner, /h-12 w-12 .*sm:h-24 sm:w-24/);
assert.match(banner, /text-base font-extrabold leading-tight .*sm:text-3xl/);
assert.match(banner, /hidden max-w-2xl .*sm:block/);
assert.match(banner, /px-3 py-2 text-xs .*sm:px-6 sm:py-3\.5 sm:text-sm/);
assert.doesNotMatch(banner, /flex-col gap-5 p-6/);
assert.match(banner, /returnTo=\$\{encodeURIComponent\("\/billing\?period=yearly"\)\}/);
// No dismiss X and no localStorage dismissal anywhere.
assert.doesNotMatch(banner, /Dismiss yearly plans promotion/);
assert.doesNotMatch(banner, /<button/);
assert.doesNotMatch(banner, /dismissKey|setDismissed/);
assert.doesNotMatch(banner, /localStorage/);
assert.doesNotMatch(landing + dashboard, /yearly-promo.*dismissed/);
// Landing homepage keeps the banner above the header; Dashboard shows it
// above Beam insights, below the stat cards. Both pass the real session.
assert.match(landing, /<YearlyPromoBanner session=\{session\} \/>/);
assert.ok(landing.indexOf("<YearlyPromoBanner") < landing.indexOf("<header"));
assert.match(dashboard, /<YearlyPromoBanner session=\{session\} className="mt-6" \/>/);
assert.ok(dashboard.indexOf("<YearlyPromoBanner") > dashboard.indexOf('label="Connected accounts"'));
assert.ok(dashboard.indexOf("<YearlyPromoBanner") < dashboard.indexOf("Beam insights"));
assert.match(billing, /params\.get\("period"\) === "yearly"/);
assert.match(changelog, /only stops showing once you subscribe to a yearly plan/);
assert.doesNotMatch(changelog, /dismiss each banner/);

// Visibility rules.
const now = Date.parse("2026-12-31T10:00:00Z");
const future = "2027-12-31T10:00:00Z";
const past = "2026-01-01T10:00:00Z";
const base = { signedIn: true, isOwner: false };
assert.equal(shouldShowYearlyPromo(null), false, "wait for session, no flash");
assert.equal(shouldShowYearlyPromo({ signedIn: false, isOwner: false }), true, "signed-out shows");
assert.equal(shouldShowYearlyPromo({ ...base, paidPlan: "free", billingPeriod: "monthly" }), true, "free shows");
assert.equal(
  shouldShowYearlyPromo({ ...base, paidPlan: "creator", billingPeriod: "monthly", subscriptionStatus: "active", currentPeriodEnd: future }),
  true,
  "monthly subscriber shows",
);
assert.equal(
  shouldShowYearlyPromo({ ...base, paidPlan: "creator", billingPeriod: "yearly", subscriptionStatus: "active", currentPeriodEnd: future }),
  false,
  "yearly subscriber hides",
);
assert.equal(
  hasYearlySubscription({ ...base, paidPlan: "basic", billingPeriod: "yearly", subscriptionStatus: "past_due", currentPeriodEnd: future }, now),
  true,
  "past-due yearly still subscribed",
);
assert.equal(
  hasYearlySubscription({ ...base, paidPlan: "professional", billingPeriod: "yearly", subscriptionStatus: "canceled", cancelAtPeriodEnd: true, currentPeriodEnd: future }, now),
  true,
  "cancelled yearly counts until period ends",
);
assert.equal(
  hasYearlySubscription({ ...base, paidPlan: "professional", billingPeriod: "yearly", subscriptionStatus: "active", currentPeriodEnd: past }, now),
  false,
  "expired yearly shows again",
);
assert.equal(
  hasYearlySubscription({ ...base, paidPlan: "free", billingPeriod: "yearly", subscriptionStatus: "active", currentPeriodEnd: future }, now),
  false,
  "free plan never counts as yearly subscription",
);
assert.equal(
  shouldShowYearlyPromo({ signedIn: true, isOwner: true, paidPlan: "free", billingPeriod: "monthly" }),
  true,
  "owner sees the promo too (only yearly subscribers hide it)",
);
console.log("yearly promo banner tests passed");
