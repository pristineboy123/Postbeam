// Welcome email copy tests. Run: node scripts/test-welcome-email.mjs
import assert from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import {
  WELCOME_CONNECT_URL,
  WELCOME_EMAIL_SUBJECT,
  welcomeEmailHtml,
  welcomeEmailText,
} from "../src/lib/welcomeEmail.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

check("subject is Pristine's approved line", () => {
  assert.equal(WELCOME_EMAIL_SUBJECT, "Welcome to Postbeam — one step left 🎬");
});
check("text has exact approved copy", () => {
  const t = welcomeEmailText();
  for (const line of [
    "Thanks for joining Postbeam. One step left before your videos can start going out: connect your accounts.",
    "WHY CONNECT?",
    "IS IT SAFE? YES.",
    "Tap Switch account on the login page.",
    "we're still in review and we notify you once it's completed.",
    "Use Profile manual share, or connect a Page for automatic posting.",
    "Reply to this email if anything blocks you. I read every one.",
    "Founder & CEO, Postbeam",
    `→ ${WELCOME_CONNECT_URL}`,
  ]) assert.ok(t.includes(line), line);
});
check("html links connect URL and keeps copy", () => {
  const h = welcomeEmailHtml();
  assert.ok(h.includes(`href="${WELCOME_CONNECT_URL}"`));
  assert.ok(h.includes("Founder &amp; CEO, Postbeam"));
  assert.ok(h.includes("postbeamhq@gmail.com"));
});
check("no placeholder or fake claims", () => {
  const all = welcomeEmailText() + welcomeEmailHtml();
  assert.ok(!all.includes("[Name]") && !all.includes("Lorem"));
});
check("new members only: existing members never emailed, no backlog send", () => {
  const db = readFileSync(new URL("../src/lib/server/db.ts", import.meta.url), "utf8");
  const admin = readFileSync(new URL("../src/app/admin/page.tsx", import.meta.url), "utf8");
  const changelog = readFileSync(new URL("../src/lib/changelog.ts", import.meta.url), "utf8");
  // Existing rows default ineligible; only first creation marks eligible.
  assert.ok(db.includes("welcome_email_eligible BOOLEAN NOT NULL DEFAULT false"));
  assert.ok(db.includes("welcome_email_eligible)"));
  assert.ok(db.includes("welcome_email_eligible = true"));
  // No backlog sender, Admin card/button, or endpoint.
  assert.ok(!db.includes("sendWelcomeEmailBacklog"));
  assert.ok(!admin.includes("WelcomeEmailCard"));
  assert.ok(!existsSync(new URL("../src/app/api/admin/welcome-email/route.ts", import.meta.url)));
  assert.ok(changelog.includes("existing members will not be emailed"));
});
console.log(`\n${passed}/5 welcome email tests passed`);
