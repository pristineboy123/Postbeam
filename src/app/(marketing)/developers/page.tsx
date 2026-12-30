import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import MarketingFooter from "@/components/MarketingFooter";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Developers — Postbeam Partner API",
  description:
    "Postbeam Partner API for CutX and other editors: connect a member, upload a video, create a draft, publish or schedule, and read publishing status.",
};

const code = "mt-3 overflow-x-auto rounded-2xl bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100";
const h2 = "mt-10 text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white";
const p = "mt-3 leading-relaxed text-zinc-600 dark:text-zinc-400";

export default function DevelopersPage() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-50 dark:bg-black">
      <div aria-hidden className="landing-bg pointer-events-none absolute inset-0" />
      <div className="relative mx-auto w-full max-w-3xl px-5 pb-16 pt-8 sm:px-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-3">
            <Image src="/postbeam-logo.jpg" alt="Postbeam logo" width={40} height={40}
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-zinc-900/10 dark:ring-white/15" />
            <span className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white">Postbeam</span>
          </Link>
          <ThemeToggle />
        </div>

        <header className="mt-12">
          <h1 className="text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white sm:text-5xl">
            Partner API
          </h1>
          <p className={p}>
            Built for CutX: a creator finishes editing, taps Publish, and the video plus
            its title, caption and hashtags transfer to Postbeam to post instantly or
            schedule. Base URL <code>https://www.postbeamhq.com/api/v1</code>.
          </p>
        </header>

        <h2 className={h2}>1. Get a partner key</h2>
        <p className={p}>
          Postbeam owner creates your key in Admin → Partner API keys with your https
          redirect address (for example <code>https://cutx.example/postbeam/callback</code>).
          The key (<code>pbp_…</code>) is shown once and belongs on your server only —
          never in browser/app code. You also receive a partner ID for connect links.
        </p>

        <h2 className={h2}>2. Connect the member</h2>
        <p className={p}>
          Send the signed-in creator to the approval page. They approve on Postbeam,
          then we redirect back to your registered address with a one-time code
          (10 minutes, single use) and your <code>state</code>.
        </p>
        <pre className={code}>{`https://www.postbeamhq.com/connect/{partnerId}
  ?redirect_uri=https://cutx.example/postbeam/callback
  &state=RANDOM_VALUE
  &scope=accounts:read uploads:write drafts:write posts:publish posts:read`}</pre>
        <p className={p}>Exchange the code server-to-server for the member token:</p>
        <pre className={code}>{`curl -X POST https://www.postbeamhq.com/api/v1/oauth/token \\
  -H "X-Postbeam-Partner-Key: pbp_..." \\
  -H "Content-Type: application/json" \\
  -d '{"code":"pbc_...","redirectUri":"https://cutx.example/postbeam/callback"}'
# -> { "accessToken": "pbm_...", "scopes": [...], "member": {...} }`}</pre>
        <p className={p}>
          Store the member token (<code>pbm_…</code>) encrypted on your server, one per
          creator. Members can revoke your app anytime in Postbeam Profile → Connected
          apps. Every API call sends both headers:
        </p>
        <pre className={code}>{`X-Postbeam-Partner-Key: pbp_...
Authorization: Bearer pbm_...`}</pre>

        <h2 className={h2}>3. Check accounts and plan</h2>
        <pre className={code}>{`GET /api/v1/accounts
# -> member plan + youtube/tiktok/instagram/facebook connected + includedInPlan`}</pre>
        <p className={p}>
          Plan gating is the member&apos;s real Postbeam plan: Free = YouTube, Starter adds
          TikTok, Creator adds Instagram/Facebook. TikTok direct posts stay private until
          TikTok&apos;s Content Posting audit passes. Facebook Page posts automatically;
          no Page returns a profile manual-share package (<code>ready_to_share</code>).
        </p>

        <h2 className={h2}>4. Upload the video</h2>
        <pre className={code}>{`POST /api/v1/uploads
{ "filename": "final.mp4", "contentType": "video/mp4",
  "sizeBytes": 48234496, "durationSeconds": 58.4 }
# small:  { uploadId, mode:"single", putUrl, headers }
# large:  { uploadId, mode:"multipart", partSizeBytes, parts:[{partNumber,offset,sizeBytes,putUrl}] }
# PUT the bytes (or each part slice) to putUrl, keep each ETag, then:
POST /api/v1/uploads/complete
{ "uploadId": "upl_...", "parts": [{ "partNumber": 1, "etag": "\\"abc\\"" }] }`}</pre>
        <p className={p}>
          Videos up to 2GB (mp4/mov/webm/m4v/mpeg). A thumbnail is the same flow with an
          image content type (jpeg/png/webp, under 2MB). Upload URLs expire in 1 hour;
          sessions in 24 hours. Send an <code>Idempotency-Key</code> header to retry safely.
        </p>

        <h2 className={h2}>5. Create the draft</h2>
        <pre className={code}>{`POST /api/v1/drafts
{ "uploadId": "upl_...", "thumbnailUploadId": "upl_...",
  "title": "He found $50,000 in a taxi",
  "caption": "What would you do?", "hashtags": ["story", "shorts"],
  "platforms": ["youtube", "tiktok"],
  "youtube": { "description": "", "tags": "story, taxi", "privacy": "public", "format": "shorts" },
  "tiktok": { "privacyLevel": "PUBLIC_TO_EVERYONE", "allowComment": true,
              "allowDuet": false, "allowStitch": false,
              "commercialDisclosure": false, "yourBrand": false, "brandedContent": false },
  "callbackUrl": "https://cutx.example/postbeam/webhook" }
# -> 201 { draft: { id, status: "draft", ... } }`}</pre>
        <p className={p}>
          TikTok requires the creator&apos;s own privacy choice — never default it for them.
          The draft appears in the member&apos;s Postbeam Posts/Calendar record.
        </p>

        <h2 className={h2}>6. Publish now or schedule</h2>
        <pre className={code}>{`POST /api/v1/drafts/{id}/publish
{ }                                            // post now
{ "scheduledAt": "2026-12-31T08:00:00+01:00",
  "timezone": "Africa/Lagos" }                 // or schedule
# -> 202 { post: { id, status: "scheduled", ... } }`}</pre>
        <p className={p}>
          Publishing twice never duplicates platform posts. Errors are honest:
          <code> upgrade_required</code>, <code>connection_missing</code> (with a connect URL),
          <code> facebook_choose_page</code>, <code>plan_limit</code>.
        </p>

        <h2 className={h2}>7. Publishing status</h2>
        <pre className={code}>{`GET /api/v1/posts/{id}
# -> { post: { status: "draft|scheduled|publishing|posted|partially_posted|failed|ready_to_share",
#              results: { youtube: { ok, url, error }, tiktok: {...},
#                         facebook: { ok, manual: "pending|shared|dismissed|expired" } } } }`}</pre>
        <p className={p}>
          Or receive a webhook at your <code>callbackUrl</code> when the post finishes
          (posted, partially posted, failed, or ready to share). We retry up to 5 times
          with backoff. Verify <code>X-Postbeam-Signature: sha256=…</code> as
          HMAC-SHA256 of the raw body using <code>sha256(memberToken)</code> hex as the key.
        </p>

        <h2 className={h2}>JavaScript example</h2>
        <pre className={code}>{`const headers = {
  "X-Postbeam-Partner-Key": process.env.POSTBEAM_PARTNER_KEY,
  Authorization: \`Bearer \${memberToken}\`,
  "Content-Type": "application/json",
};
const draft = await fetch("https://www.postbeamhq.com/api/v1/drafts", {
  method: "POST", headers: { ...headers, "Idempotency-Key": editId },
  body: JSON.stringify({ uploadId, title, caption, hashtags, platforms }),
}).then((r) => r.json());
await fetch(\`https://www.postbeamhq.com/api/v1/drafts/\${draft.draft.id}/publish\`, {
  method: "POST", headers, body: JSON.stringify({}),
});`}</pre>

        <h2 className={h2}>Errors, scopes, rate limits</h2>
        <p className={p}>
          Errors return <code>{"{ error: { code, message } }"}</code> with 400/401/403/404/409/429/502.
          Scopes: <code>accounts:read</code>, <code>uploads:write</code>, <code>drafts:write</code>,{" "}
          <code>posts:publish</code>, <code>posts:read</code>. Default rate limit is 120
          requests/minute per partner + member. Keys and tokens are stored hashed,
          shown once, and revocable by the owner or the member.
        </p>

        <MarketingFooter />
      </div>
    </div>
  );
}
