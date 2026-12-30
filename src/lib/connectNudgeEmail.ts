// Connect-nudge email copy (draft approved by Pristine 2026-12-30).
// Sent ~1 day after signup, only to new members who connected nothing.
// Pure + testable, mirroring welcomeEmail.ts.
export const CONNECT_NUDGE_CONNECT_URL = "https://www.postbeamhq.com/accounts";

function firstName(name?: string | null): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  // Keep it to a plausible first name; anything odd falls back to no name.
  return /^[\p{L}][\p{L}'-]{0,39}$/u.test(first) ? first : "";
}

export function connectNudgeSubject(name?: string | null): string {
  const first = firstName(name);
  return first
    ? `Your first post is waiting, ${first}`
    : "Your first post is waiting";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function connectNudgeEmailText(name?: string | null): string {
  const first = firstName(name);
  return [
    first ? `Hi ${first},` : "Hi,",
    "",
    "Quick nudge: your Postbeam account is ready, but nothing can post until you connect an account.",
    "",
    "Postbeam posts through each platform's official API. Connect once, then upload one video and schedule it everywhere. Until you connect, your videos stay as drafts.",
    "",
    "It's safe: you log in on each platform's own official page. Postbeam never sees or asks for your password. Disconnect anytime.",
    "",
    "Connect now:",
    `→ ${CONNECT_NUDGE_CONNECT_URL}`,
    "",
    "Already tried and something got in the way?",
    "",
    "1. Wrong account showing? Tap Switch account on the platform login page and pick the right one.",
    "2. TikTok post came out private? That's TikTok's audit rule for new apps — we're in review and we'll notify you once it's completed.",
    "3. Facebook has no Page? Use Profile manual share, or connect a Page for automatic posting.",
    "",
    "Reply to this email if anything else blocks you. I read every one.",
    "",
    "Cheers,",
    "Pristine",
    "Founder & CEO, Postbeam",
    "",
    "—",
    "Postbeam · https://www.postbeamhq.com · Support: postbeamhq@gmail.com",
  ].join("\n");
}

export function connectNudgeEmailHtml(name?: string | null): string {
  const first = firstName(name);
  const greeting = first ? `Hi ${escapeHtml(first)},` : "Hi,";
  const p = "margin:0 0 16px;line-height:1.6;color:#18181b;font-size:16px";
  return `<!doctype html><html><body style="margin:0;background:#fafafa;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;padding:32px 28px">
<p style="${p}">${greeting}</p>
<p style="${p}">Quick nudge: your Postbeam account is ready, but nothing can post until you connect an account.</p>
<p style="${p}">Postbeam posts through each platform's official API. Connect once, then upload one video and schedule it everywhere. Until you connect, your videos stay as drafts.</p>
<p style="${p}">It's safe: you log in on each platform's own official page. Postbeam never sees or asks for your password. Disconnect anytime.</p>
<p style="${p}"><strong>Connect now:</strong><br>→ <a href="${CONNECT_NUDGE_CONNECT_URL}" style="color:#dc2626;font-weight:700">${CONNECT_NUDGE_CONNECT_URL}</a></p>
<p style="${p}">Already tried and something got in the way?</p>
<ol style="margin:0 0 16px;padding-left:22px;line-height:1.6;color:#18181b;font-size:16px">
<li style="margin-bottom:8px">Wrong account showing? Tap Switch account on the platform login page and pick the right one.</li>
<li style="margin-bottom:8px">TikTok post came out private? That's TikTok's audit rule for new apps — we're in review and we'll notify you once it's completed.</li>
<li>Facebook has no Page? Use Profile manual share, or connect a Page for automatic posting.</li>
</ol>
<p style="${p}">Reply to this email if anything else blocks you. I read every one.</p>
<p style="${p}">Cheers,<br>Pristine<br>Founder &amp; CEO, Postbeam</p>
<hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0 12px">
<p style="margin:0;line-height:1.5;color:#71717a;font-size:12px">Postbeam · <a href="https://www.postbeamhq.com" style="color:#71717a">postbeamhq.com</a> · Support: postbeamhq@gmail.com</p>
</div></body></html>`;
}
