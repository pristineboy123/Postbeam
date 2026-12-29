// Unit tests for publish-readiness classification (Create/Bulk popup).
// Run: node scripts/test-platform-connections.mjs
import assert from "node:assert";
import {
  classifyFacebookStatus,
  classifySimpleStatus,
  platformIssuesSelected,
} from "../src/lib/platformConnections.ts";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

check("facebook truly disconnected -> not-connected", () => {
  assert.deepEqual(classifyFacebookStatus({ connected: false }), {
    id: "facebook",
    kind: "not-connected",
  });
});

check("facebook expired -> reconnect, not 'not connected'", () => {
  assert.equal(
    classifyFacebookStatus({ connected: false, reconnectRequired: true }).kind,
    "reconnect",
  );
});

check("facebook connected, no Page -> facebook-no-page with account name", () => {
  assert.deepEqual(
    classifyFacebookStatus({
      connected: true,
      platforms: { facebook: true, instagram: true },
      pages: [],
      needsPageSelection: false,
      user: { name: "Aziegbe John" },
    }),
    { id: "facebook", kind: "facebook-no-page", accountName: "Aziegbe John" },
  );
});

check("facebook connected, one Page -> ready", () => {
  assert.equal(
    classifyFacebookStatus({
      connected: true,
      pages: [{ id: "1" }],
      selectedPageId: "1",
      needsPageSelection: false,
    }),
    null,
  );
});

check("facebook connected, Page selected of many -> ready", () => {
  assert.equal(
    classifyFacebookStatus({
      connected: true,
      pages: [{ id: "1" }, { id: "2" }],
      selectedPageId: "2",
      selectedPage: { id: "2" },
      needsPageSelection: false,
    }),
    null,
  );
});

check("facebook connected, many Pages unselected -> facebook-choose-page", () => {
  assert.deepEqual(
    classifyFacebookStatus({
      connected: true,
      pages: [{ id: "1" }, { id: "2" }, { id: "3" }],
      selectedPageId: null,
      selectedPage: null,
      needsPageSelection: true,
      user: { name: "Aziegbe John" },
    }),
    {
      id: "facebook",
      kind: "facebook-choose-page",
      accountName: "Aziegbe John",
      pageCount: 3,
    },
  );
});

check("facebook disconnected alone (Meta row remains) -> not-connected", () => {
  assert.equal(
    classifyFacebookStatus({
      connected: true,
      platforms: { facebook: false, instagram: true },
      pages: [{ id: "1" }],
    }).kind,
    "not-connected",
  );
});

check("unknown status -> undefined, never a false popup", () => {
  assert.equal(classifyFacebookStatus(null), undefined);
  assert.equal(classifySimpleStatus("youtube", null), undefined);
});

check("simple platforms: connected ready, expired reconnect, else not-connected", () => {
  assert.equal(classifySimpleStatus("instagram", { connected: true }), null);
  assert.equal(
    classifySimpleStatus("tiktok", { connected: false, reconnectRequired: true }).kind,
    "reconnect",
  );
  assert.equal(
    classifySimpleStatus("youtube", { connected: false }).kind,
    "not-connected",
  );
});

check("selected issues keep order, skip ready/unknown/unselected", () => {
  const issues = platformIssuesSelected(["youtube", "facebook", "tiktok"], {
    youtube: null,
    facebook: { id: "facebook", kind: "facebook-no-page" },
    // tiktok absent = unknown
  });
  assert.deepEqual(issues, [{ id: "facebook", kind: "facebook-no-page" }]);
});

console.log(`${passed} passed`);
