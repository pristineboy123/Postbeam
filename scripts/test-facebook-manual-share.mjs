// Unit tests: Facebook destination + manual-share state transitions.
// Run: node scripts/test-facebook-manual-share.mjs
import assert from "node:assert";
import {
  classifyFacebookDestination,
  isManualPending,
  manualPendingResult,
  manualShareCaption,
  statusAfterManualResolution,
  transitionManualResult,
} from "../src/lib/facebookDestination.ts";

let passed = 0;
function check(name, fn) { fn(); passed++; console.log(`ok - ${name}`); }

check("no Page -> profile manual", () => {
  const d = classifyFacebookDestination({ connected: true, pages: [], user: { name: "A" } });
  assert.equal(d.mode, "profile-manual");
  assert.equal(d.label, "Profile (manual share)");
});
check("selected Page -> page automatic with name", () => {
  const d = classifyFacebookDestination({
    connected: true, pages: [{ id: "1", name: "Postbeam" }, { id: "2", name: "Other" }],
    selectedPageId: "1", selectedPage: { id: "1", name: "Postbeam" },
  });
  assert.equal(d.mode, "page");
  assert.equal(d.label, "Postbeam (automatic)");
});
check("single Page -> page automatic", () => {
  assert.equal(classifyFacebookDestination({ connected: true, pages: [{ id: "1", name: "P" }] }).mode, "page");
});
check("many Pages unselected -> choose-page; preferProfile -> manual", () => {
  const status = { connected: true, pages: [{ id: "1" }, { id: "2" }], needsPageSelection: true };
  assert.equal(classifyFacebookDestination(status).mode, "choose-page");
  assert.equal(classifyFacebookDestination(status, true).mode, "profile-manual");
});
check("disconnected / reconnect / unknown", () => {
  assert.equal(classifyFacebookDestination({ connected: false }).mode, "not-connected");
  assert.equal(classifyFacebookDestination({ connected: false, reconnectRequired: true }).mode, "reconnect");
  assert.equal(classifyFacebookDestination(null).mode, "unknown");
  assert.equal(classifyFacebookDestination({ connected: true, platforms: { facebook: false }, pages: [] }).mode, "not-connected");
});
check("pending is neither ok nor failure-shaped", () => {
  const r = manualPendingResult(new Date("2026-12-29T00:00:00Z"));
  assert.equal(r.ok, false);
  assert.equal(r.manual, "pending");
  assert.equal(r.error, undefined);
  assert.equal(isManualPending({ facebook: r }), true);
});
check("transitions: shared ok, dismissed/expired not ok, idempotent", () => {
  const pending = manualPendingResult();
  const shared = transitionManualResult(pending, "shared");
  assert.deepEqual([shared.ok, shared.manual], [true, "shared"]);
  assert.equal(transitionManualResult(shared, "dismissed"), shared);
  assert.equal(transitionManualResult(pending, "dismissed").ok, false);
  assert.equal(transitionManualResult(pending, "expired").manual, "expired");
});
check("status after resolution", () => {
  assert.equal(statusAfterManualResolution({ facebook: transitionManualResult(manualPendingResult(), "shared") }), "posted");
  assert.equal(statusAfterManualResolution({ facebook: transitionManualResult(manualPendingResult(), "dismissed"), youtube: { ok: true, at: "" } }), "posted");
  assert.equal(statusAfterManualResolution({ facebook: transitionManualResult(manualPendingResult(), "dismissed") }), "failed");
});
check("caption package text", () => {
  assert.equal(manualShareCaption("Title", "#tags"), "Title\n\n#tags");
  assert.equal(manualShareCaption("Title", "  "), "Title");
});
console.log(`${passed} passed`);
