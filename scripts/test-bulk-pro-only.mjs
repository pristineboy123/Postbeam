// Bulk upload must be Pro-only: feature gate, UI links, route lock, API.
// Run: node scripts/test-bulk-pro-only.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { planHasFeature } from "../src/lib/features.ts";
import { resolveEffectivePlan } from "../src/lib/planGrant.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

check("only professional has bulkUpload", () => {
  for (const plan of ["free", "basic", "creator"])
    assert.equal(planHasFeature(plan, "bulkUpload"), false, plan);
  assert.equal(planHasFeature("professional", "bulkUpload"), true);
});

check("owner and granted Pro resolve to professional; expired grant does not", () => {
  assert.equal(resolveEffectivePlan({ paidPlan: "free", isOwner: true }).plan, "professional");
  const now = Date.parse("2027-01-01T12:00:00Z");
  assert.equal(resolveEffectivePlan({
    paidPlan: "creator", grantedPlan: "professional",
    grantUntil: new Date(now + 86400000).toISOString(), now,
  }).plan, "professional");
  assert.equal(resolveEffectivePlan({
    paidPlan: "creator", grantedPlan: "professional",
    grantUntil: new Date(now - 86400000).toISOString(), now,
  }).plan, "creator");
});

check("bulk links hidden unless bulkUpload (Create, Calendar, Posts)", () => {
  for (const p of ["src/app/(app)/create/page.tsx", "src/app/(app)/calendar/page.tsx", "src/app/(app)/posts/page.tsx"]) {
    const src = read(p);
    assert.match(src, /planHasFeature\(planId, "bulkUpload"\) && \(/, p);
    assert.equal((src.match(/href="\/create\/bulk"/g) ?? []).length, 1, p);
  }
});

check("bulk route locks non-Pro and tags submissions as bulk", () => {
  const src = read("src/app/(app)/create/bulk/page.tsx");
  assert.match(src, /if \(!planHasFeature\(planId, "bulkUpload"\)\)/);
  assert.match(src, /<LockedFeature feature="bulkUpload" \/>/);
  assert.match(src, /source: "bulk"/);
});

check("server rejects bulk and firstComment from non-Pro", () => {
  const src = read("src/app/api/posts/route.ts");
  assert.match(src, /body\.source === "bulk" && !planHasFeature\(plan, "bulkUpload"\)/);
  assert.match(src, /body\.firstComment\?\.trim\(\) && !planHasFeature\(plan, "firstComment"\)/);
  assert.match(read("src/lib/schedule.ts"), /source: input\.source \?\? "single"/);
});

console.log(`\n${passed}/5 bulk-pro-only tests passed`);
