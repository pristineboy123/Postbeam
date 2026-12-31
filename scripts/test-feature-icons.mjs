import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("src/app/(marketing)/page.tsx", "utf8");
const icons = readFileSync("src/components/FeatureIcon.tsx", "utf8");
const changelog = readFileSync("src/lib/changelog.ts", "utf8");

for (const name of ["upload", "schedule", "calendar", "platforms", "best-time", "hashtags", "week"]) {
  assert.match(page, new RegExp(`icon: "${name}"`), `landing card uses ${name}`);
  assert.match(icons, new RegExp(`case "${name}"`), `SVG exists for ${name}`);
}
assert.equal((page.match(/<FeatureIcon name=/g) ?? []).length, 2, "features and benefits render FeatureIcon");
for (const glyph of ["⬆", "◷", "▦", "✦"]) assert.ok(!page.includes(`icon: "${glyph}"`), `old glyph ${glyph} removed`);
assert.match(icons, /<svg viewBox="0 0 24 24"/);
assert.match(icons, /bg-gradient-to-br from-red-500\/25/);
assert.match(changelog, /Professional feature icons/);
console.log("feature icons: 7/7 professional SVG cards");
