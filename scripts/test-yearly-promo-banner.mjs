import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const landing = readFileSync("src/app/(marketing)/page.tsx", "utf8");
const dashboard = readFileSync("src/app/(app)/dashboard/page.tsx", "utf8");
const banner = readFileSync("src/components/YearlyPromoBanner.tsx", "utf8");
const billing = readFileSync("src/app/(app)/billing/page.tsx", "utf8");
assert.match(banner, /Save 40% when you pay yearly/);
assert.match(banner, /from-blue-700 via-blue-600 to-sky-500/);
assert.doesNotMatch(banner, /twelve months of credits/);
assert.match(banner, /\/billing\?period=yearly/);
assert.match(banner, /postbeam-yearly-promo-dismissed/);
assert.match(banner, /returnTo=\$\{encodeURIComponent\("\/billing\?period=yearly"\)\}/);
// Landing homepage keeps the banner above the header.
assert.ok(landing.indexOf("<YearlyPromoBanner") < landing.indexOf("<header"));
// Dashboard shows it above Beam insights, below the stat cards, with its
// own dismiss key so closing one surface does not hide the other.
assert.match(dashboard, /postbeam-yearly-promo-dashboard-dismissed/);
assert.ok(dashboard.indexOf("<YearlyPromoBanner") > dashboard.indexOf('label="Connected accounts"'));
assert.ok(dashboard.indexOf("<YearlyPromoBanner") < dashboard.indexOf("Beam insights"));
assert.match(billing, /params\.get\("period"\) === "yearly"/);
console.log("yearly promo banner tests passed");
