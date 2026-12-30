// Pristine's approved welcome email copy (2026-12-30). Pure + testable.
export const WELCOME_EMAIL_SUBJECT = "Welcome to Postbeam — one step left 🎬";
export const WELCOME_CONNECT_URL = "https://www.postbeamhq.com/accounts";

export function welcomeEmailText(): string {
  return [
    "Hi",
    "",
    "Thanks for joining Postbeam. One step left before your videos can start going out: connect your accounts.",
    "",
    "WHY CONNECT?",
    "Postbeam posts through each platform's official API. Connect YouTube, TikTok, Instagram or Facebook once, then upload one video and schedule it everywhere. Until you connect, nothing can post.",
    "",
    "IS IT SAFE? YES.",
    "You log in on each platform's own official page. Postbeam never sees or asks for your password. Disconnect anytime.",
    "",
    "Connect now:",
    `→ ${WELCOME_CONNECT_URL}`,
    "",
    "STUCK?",
    "1. Wrong account showing? Tap Switch account on the login page.",
    "2. TikTok post private for now? That's TikTok's audit rule for new apps — we're still in review and we notify you once it's completed.",
    "3. Facebook no Page? Use Profile manual share, or connect a Page for automatic posting.",
    "",
    "Reply to this email if anything blocks you. I read every one.",
    "",
    "Cheers,",
    "Pristine",
    "Founder & CEO, Postbeam",
    "",
    "—",
    "Postbeam · https://www.postbeamhq.com · Support: postbeamhq@gmail.com",
  ].join("\n");
}

export function welcomeEmailHtml(): string {
  const p = "margin:0 0 16px;line-height:1.6;color:#18181b;font-size:16px";
  const h = "margin:24px 0 8px;line-height:1.4;color:#18181b;font-size:16px;font-weight:700;letter-spacing:.02em";
  return `<!doctype html><html><body style="margin:0;background:#fafafa;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;padding:32px 28px">
<p style="${p}">Hi</p>
<p style="${p}">Thanks for joining Postbeam. One step left before your videos can start going out: connect your accounts.</p>
<p style="${h}">WHY CONNECT?</p>
<p style="${p}">Postbeam posts through each platform's official API. Connect YouTube, TikTok, Instagram or Facebook once, then upload one video and schedule it everywhere. Until you connect, nothing can post.</p>
<p style="${h}">IS IT SAFE? YES.</p>
<p style="${p}">You log in on each platform's own official page. Postbeam never sees or asks for your password. Disconnect anytime.</p>
<p style="${p}"><strong>Connect now:</strong><br>→ <a href="${WELCOME_CONNECT_URL}" style="color:#dc2626;font-weight:700">${WELCOME_CONNECT_URL}</a></p>
<p style="${h}">STUCK?</p>
<ol style="margin:0 0 16px;padding-left:22px;line-height:1.6;color:#18181b;font-size:16px">
<li style="margin-bottom:8px">Wrong account showing? Tap Switch account on the login page.</li>
<li style="margin-bottom:8px">TikTok post private for now? That's TikTok's audit rule for new apps — we're still in review and we notify you once it's completed.</li>
<li>Facebook no Page? Use Profile manual share, or connect a Page for automatic posting.</li>
</ol>
<p style="${p}">Reply to this email if anything blocks you. I read every one.</p>
<p style="${p}">Cheers,<br>Pristine<br>Founder &amp; CEO, Postbeam</p>
<hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0 12px">
<p style="margin:0;line-height:1.5;color:#71717a;font-size:12px">Postbeam · <a href="https://www.postbeamhq.com" style="color:#71717a">postbeamhq.com</a> · Support: postbeamhq@gmail.com</p>
</div></body></html>`;
}
