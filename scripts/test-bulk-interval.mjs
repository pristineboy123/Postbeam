// Flexible bulk stagger: minutes, hours, days, weeks.
// Run: node scripts/test-bulk-interval.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  BULK_INTERVAL_UNITS,
  bulkIntervalError,
  bulkIntervalLabel,
  bulkIntervalMs,
} from "../src/lib/bulkInterval.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

check("all four units offered", () => {
  assert.deepEqual(BULK_INTERVAL_UNITS, ["minutes", "hours", "days", "weeks"]);
});

check("30 minutes, 2 hours, 1 day, 1 week calculate correctly", () => {
  assert.equal(bulkIntervalMs(30, "minutes"), 30 * 60 * 1000);
  assert.equal(bulkIntervalMs(2, "hours"), 2 * 60 * 60 * 1000);
  assert.equal(bulkIntervalMs(1, "days"), 24 * 60 * 60 * 1000);
  assert.equal(bulkIntervalMs(1, "weeks"), 7 * 24 * 60 * 60 * 1000);
  assert.equal(bulkIntervalMs(3, "weeks"), 21 * 24 * 60 * 60 * 1000);
});

check("validation: whole number, 5-minute floor, 52-week ceiling", () => {
  assert.equal(bulkIntervalMs(0, "days"), null);
  assert.equal(bulkIntervalMs(1.5, "hours"), null);
  assert.equal(bulkIntervalMs(4, "minutes"), null);
  assert.match(bulkIntervalError(4, "minutes"), /at least 5 minutes/);
  assert.equal(bulkIntervalMs(5, "minutes"), 5 * 60 * 1000);
  assert.equal(bulkIntervalMs(52, "weeks") !== null, true);
  assert.equal(bulkIntervalMs(53, "weeks"), null);
  assert.match(bulkIntervalError(53, "weeks"), /at most 52 weeks/);
  assert.equal(bulkIntervalError(30, "minutes"), null);
});

check("labels singular/plural", () => {
  assert.equal(bulkIntervalLabel(30, "minutes"), "30 minutes");
  assert.equal(bulkIntervalLabel(1, "weeks"), "1 week");
  assert.equal(bulkIntervalLabel(2, "hours"), "2 hours");
});

check("bulk page wires units, presets and preview", () => {
  const src = readFileSync(
    new URL("../src/app/(app)/create/bulk/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /BULK_INTERVAL_UNITS\.map/);
  assert.match(src, /\[30, "minutes"\]/);
  assert.match(src, /\[2, "hours"\]/);
  assert.match(src, /one every/);
  assert.match(src, /bulkIntervalMs\(intervalNumber, intervalUnit\)/);
});

console.log(`\n${passed}/5 bulk-interval tests passed`);
