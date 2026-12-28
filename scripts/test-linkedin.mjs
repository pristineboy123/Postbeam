// Unit tests for LinkedIn payload builders + commentary escaping.
// Run: node scripts/test-linkedin.mjs
import assert from "node:assert";
import {
  buildLinkedInAuthorizationUrl,
  escapeLinkedInCommentary,
  linkedInCreatePostBody,
  linkedInFinalizeUploadBody,
  linkedInInitializeUploadBody,
  LINKEDIN_SCOPES,
} from "../src/lib/linkedinShared.ts";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

check("scopes are exactly openid profile w_member_social", () => {
  assert.deepEqual(LINKEDIN_SCOPES, ["openid", "profile", "w_member_social"]);
});

check("authorization URL carries code flow, redirect, state, scopes", () => {
  const url = new URL(buildLinkedInAuthorizationUrl(
    { clientId: "cid", redirectUri: "https://www.postbeamhq.com/api/auth/linkedin/callback" },
    "state123",
  ));
  assert.equal(url.origin + url.pathname, "https://www.linkedin.com/oauth/v2/authorization");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("client_id"), "cid");
  assert.equal(url.searchParams.get("redirect_uri"), "https://www.postbeamhq.com/api/auth/linkedin/callback");
  assert.equal(url.searchParams.get("state"), "state123");
  assert.equal(url.searchParams.get("scope"), "openid profile w_member_social");
});

check("initializeUpload body: person owner, exact size, no captions/thumbnail", () => {
  assert.deepEqual(linkedInInitializeUploadBody("urn:li:person:abc", 12345), {
    initializeUploadRequest: {
      owner: "urn:li:person:abc",
      fileSizeBytes: 12345,
      uploadCaptions: false,
      uploadThumbnail: false,
    },
  });
});

check("finalizeUpload body keeps uploadToken and ETag order", () => {
  const body = linkedInFinalizeUploadBody(
    { videoUrn: "urn:li:video:1", uploadToken: "", instructions: [] },
    ["etag1", "etag2"],
  );
  assert.deepEqual(body, {
    finalizeUploadRequest: {
      video: "urn:li:video:1",
      uploadToken: "",
      uploadedPartIds: ["etag1", "etag2"],
    },
  });
});

check("commentary escaping: reserved chars escaped, hashtags templated", () => {
  assert.equal(
    escapeLinkedInCommentary("He paid $50,000 (really!) #storytime #fyp"),
    "He paid $50,000 \\(really!\\) {hashtag|\\#|storytime} {hashtag|\\#|fyp}",
  );
  assert.equal(escapeLinkedInCommentary("a|b {c} @d [e]"), "a\\|b \\{c\\} \\@d \\[e\\]");
  assert.equal(escapeLinkedInCommentary("plain text"), "plain text");
});

check("create post body: public personal-profile video post", () => {
  const body = linkedInCreatePostBody({
    authorUrn: "urn:li:person:abc",
    commentary: "Title\n\nCaption #tag",
    title: "Title",
    videoUrn: "urn:li:video:1",
  });
  assert.equal(body.author, "urn:li:person:abc");
  assert.equal(body.visibility, "PUBLIC");
  assert.equal(body.lifecycleState, "PUBLISHED");
  assert.equal(body.distribution.feedDistribution, "MAIN_FEED");
  assert.deepEqual(body.content, { media: { title: "Title", id: "urn:li:video:1" } });
  assert.ok(body.commentary.includes("{hashtag|\\#|tag}"));
});

console.log(`\n${passed} LinkedIn checks passed`);
