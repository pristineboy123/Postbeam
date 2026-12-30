// Connect-nudge email tests. Run: node scripts/test-connect-nudge-email.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  CONNECT_NUDGE_CONNECT_URL,
  connectNudgeEmailHtml,
  connectNudgeEmailText,
  connectNudgeSubject,
} from "../src/lib/connectNudgeEmail.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

check("subject personalizes with first name, falls back cleanly", () => {
  assert.equal(connectNudgeSubject("Ada Lovelace"), "Your first post is waiting, Ada");
  assert.equal(connectNudgeSubject(""), "Your first post is waiting");
  assert.equal(connectNudgeSubject(null), "Your first post is waiting");
  assert.equal(connectNudgeSubject("<script>"), "Your first post is waiting");
});
check("text has approved draft copy", () => {
  const t = connectNudgeEmailText("Ada Lovelace");
  for (const line of [
    "Hi Ada,",
    "Quick nudge: your Postbeam account is ready, but nothing can post until you connect an account.",
    "Until you connect, your videos stay as drafts.",
    "Postbeam never sees or asks for your password. Disconnect anytime.",
    `→ ${CONNECT_NUDGE_CONNECT_URL}`,
    "Already tried and something got in the way?",
    "Tap Switch account on the platform login page and pick the right one.",
    "we're in review and we'll notify you once it's completed.",
    "Use Profile manual share, or connect a Page for automatic posting.",
    "Reply to this email if anything else blocks you. I read every one.",
    "Founder & CEO, Postbeam",
  ]) assert.ok(t.includes(line), line);
  assert.ok(connectNudgeEmailText().startsWith("Hi,\n"));
});
check("html links connect URL, escapes name, no placeholders", () => {
  const h = connectNudgeEmailHtml("Ada");
  assert.ok(h.includes(`href="${CONNECT_NUDGE_CONNECT_URL}"`));
  assert.ok(h.includes("Hi Ada,"));
  assert.ok(h.includes("Founder &amp; CEO, Postbeam"));
  assert.ok(h.includes("postbeamhq@gmail.com"));
  const all = connectNudgeEmailText("Ada") + h;
  assert.ok(!all.includes("[Name]") && !all.includes("Lorem"));
});
check("new members only, once, only if nothing connected, dormant-safe", () => {
  const db = readFileSync(new URL("../src/lib/server/db.ts", import.meta.url), "utf8");
  const email = readFileSync(new URL("../src/lib/server/email.ts", import.meta.url), "utf8");
  const ping = readFileSync(new URL("../src/app/api/cron/ping/route.ts", import.meta.url), "utf8");
  const changelog = readFileSync(new URL("../src/lib/changelog.ts", import.meta.url), "utf8");
  // Same eligibility cutoff as welcome; ~1 day delay; blocked skipped.
  assert.ok(db.includes("connect_nudge_sent_at TIMESTAMPTZ"));
  assert.ok(db.includes("welcome_email_eligible = true AND connect_nudge_sent_at IS NULL"));
  assert.ok(db.includes("created_at <= now() - interval '1 day'"));
  assert.ok(db.includes("blocked = false AND welcome_email_eligible = true"));
  // Never if connected by send time; connected members suppressed.
  assert.ok(db.includes("NOT EXISTS (SELECT 1 FROM platform_connections"));
  assert.ok(db.includes("EXISTS (SELECT 1 FROM platform_connections"));
  // Exactly once: claim lock + stale reclaim + Resend idempotency.
  assert.ok(db.includes("connect_nudge_claimed_at < now() - interval '15 minutes'"));
  assert.ok(email.includes("postbeam-connect-nudge-${memberId}"));
  assert.ok(email.includes('reply_to: "postbeamhq@gmail.com"'));
  // Dormant until key: no claim while unconfigured.
  assert.ok(db.includes("if (!emailConfigured()) return { sent: false, skipped: true"));
  assert.ok(db.includes("if (!emailConfigured()) return { sent: 0, skipped: 0, configured: false }"));
  // Piggybacks existing ping, hourly throttle, capped batch.
  assert.ok(ping.includes("processConnectNudges"));
  assert.ok(db.includes("60 * 60 * 1000"));
  assert.ok(db.includes("Math.min(limit, 50)"));
  assert.ok(changelog.includes("never to existing members"));
});
console.log(`\n${passed}/4 connect nudge email tests passed`);
