// Unit tests: YouTube options mapping for Create/Bulk + scheduled posts.
// Run: node scripts/test-youtube-options.mjs
import assert from "node:assert";
import {
  DEFAULT_YOUTUBE_OPTIONS,
  parseYouTubeOptions,
  parseYouTubeTags,
  resolveYouTubeUpload,
  validateYouTubeOptions,
} from "../src/lib/youtubeOptions.ts";

let passed = 0;
function check(name, fn) { fn(); passed++; console.log(`ok - ${name}`); }

check("Create defaults are Public + Shorts", () => {
  assert.equal(DEFAULT_YOUTUBE_OPTIONS.privacy, "public");
  assert.equal(DEFAULT_YOUTUBE_OPTIONS.format, "shorts");
});
check("old scheduled post (no options) keeps old behaviour", () => {
  const r = resolveYouTubeUpload({ title: "Hello", caption: "cap", options: null });
  assert.deepEqual(r, { title: "Hello", description: "cap", tags: [], privacyStatus: "public" });
});
check("Shorts adds #Shorts to title and description once", () => {
  const r = resolveYouTubeUpload({ title: "Hello", caption: "cap", options: { ...DEFAULT_YOUTUBE_OPTIONS } });
  assert.equal(r.title, "Hello #Shorts");
  assert.equal(r.description, "cap\n\n#Shorts");
  const again = resolveYouTubeUpload({ title: "Hello #Shorts", caption: "#shorts cap", options: { ...DEFAULT_YOUTUBE_OPTIONS } });
  assert.equal(again.title, "Hello #Shorts");
  assert.equal(again.description, "#shorts cap");
});
check("description wins over caption, blank falls back", () => {
  const opts = { ...DEFAULT_YOUTUBE_OPTIONS, format: "long", description: "real desc" };
  assert.equal(resolveYouTubeUpload({ title: "T", caption: "cap", options: opts }).description, "real desc");
  assert.equal(resolveYouTubeUpload({ title: "T", caption: "cap", options: { ...opts, description: "  " } }).description, "cap");
});
check("long-form adds no #Shorts and privacy carries", () => {
  const r = resolveYouTubeUpload({ title: "T", caption: "c", options: { description: "", tags: "", privacy: "unlisted", format: "long" } });
  assert.equal(r.title, "T");
  assert.equal(r.privacyStatus, "unlisted");
});
check("tags parse, strip #, dedupe", () => {
  assert.deepEqual(parseYouTubeTags("shorts, #Animation, shorts, story time"), ["shorts", "Animation", "story time"]);
});
check("title capped at 100 with #Shorts suffix", () => {
  const r = resolveYouTubeUpload({ title: "x".repeat(120), caption: "", options: { ...DEFAULT_YOUTUBE_OPTIONS } });
  assert.equal(r.title.length, 100);
  assert.ok(r.title.endsWith("#Shorts"));
});
check("parse stored options, invalid privacy falls back public", () => {
  assert.deepEqual(
    parseYouTubeOptions({ description: "d", tags: "a,b", privacy: "private", format: "long" }),
    { description: "d", tags: "a,b", privacy: "private", format: "long" },
  );
  assert.equal(parseYouTubeOptions({ privacy: "bogus" }).privacy, "public");
  assert.equal(parseYouTubeOptions(null), null);
});
check("validation catches long description/tags", () => {
  assert.ok(validateYouTubeOptions({ ...DEFAULT_YOUTUBE_OPTIONS, description: "x".repeat(5001) }));
  assert.ok(validateYouTubeOptions({ ...DEFAULT_YOUTUBE_OPTIONS, tags: "x".repeat(501) }));
  assert.equal(validateYouTubeOptions(DEFAULT_YOUTUBE_OPTIONS), null);
});

console.log(`\n${passed} passed`);
