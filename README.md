# Postbeam

A Postiz-style social media scheduler, built for Pristine: upload a video
once, then **schedule it or post it instantly** to YouTube, TikTok,
Instagram and Facebook. X and LinkedIn are **coming soon**.

Built with **Next.js + TypeScript + Tailwind CSS** — the standard modern
web stack, and good practice for a computer science student.

> **Honest status:** the dashboard, create-post flow, calendar and
> accounts pages all work, and queued posts are saved in your browser
> (localStorage). YouTube now has a real Google OAuth connection,
> channel-statistics reading and a direct test-upload form on
> Accounts. Automatic scheduled publishing still needs cloud video
> storage + a background scheduler, and TikTok/Instagram/Facebook
> still need their developer approvals (see Roadmap below).

## How to run it

You need [Node.js](https://nodejs.org) (version 20 or newer) and VS Code.

```bash
# 1. Open this folder in VS Code, then open the terminal (Terminal → New Terminal)
# 2. Install the packages (only needed the first time)
npm install

# 3. Start the development server
npm run dev
```

Then open **http://localhost:3000** in your browser.

While `npm run dev` is running, every time you save a file the page
updates automatically. Press `Ctrl + C` in the terminal to stop it.

Other commands:

```bash
npm run build   # production build — checks the whole app compiles
npm start       # run the production build
npm run lint    # check code style / common mistakes
```

## What you can do in this version

- **Landing page (`/`)** — the first page visitors see: logo, headline,
  Continue with Google / Continue with Apple buttons, and poster cards
  for the platforms (X + LinkedIn posters carry a "Coming soon" badge).
  **Continue with Google is live**: it runs the real Google OAuth
  sign-in (openid email profile, state + PKCE) and sets an
  encrypted httpOnly session cookie for 30 days — no Postbeam
  passwords. It reuses the YouTube OAuth client, so Google Cloud
  needs both redirect URIs (see `.env.example`). Apple sign-in
  is coming soon ($99/year Apple Developer account). Signed-in
  members see their name/email/photo in the sidebar and Profile,
  with Sign out; only `POSTBEAM_OWNER_EMAIL` sees Admin.
- **Dashboard (`/dashboard`)** — greeting with your profile picture,
  stats (scheduled / posted / drafts / connected accounts), upcoming
  scheduled posts, recent posts.
- **Dark / light mode** — use the sun/moon toggle (top-right of the
  landing page, bottom of the sidebar in the app). Your choice is
  remembered; first visit follows your system setting, with dark as
  the brand default. See `src/components/ThemeToggle.tsx`.
- **Default profile picture** — every new member starts with the red
  Postbeam P as their avatar (`src/components/Avatar.tsx`). After
  Google sign-in, the member's Google photo is used if they have
  one; otherwise the P stays.
- **Search-engine logo & metadata** — the red P is the favicon,
  Apple touch icon, OpenGraph/Twitter share image and web-app
  manifest icon (see `metadata` in `src/app/layout.tsx`,
  `src/app/manifest.ts`, `src/app/icon.jpg`). Search engines pick
  this up once the site is hosted live on a real domain; localhost
  never appears in Google.
- **Create post (`/create`)** — drag & drop a video (or click to
  browse) and preview it; dropping a new video onto the preview
  replaces it. Write a
  title and caption, tick the platforms (YouTube, TikTok, Instagram,
  Facebook — with plan lock tags; X and LinkedIn show greyed-out
  "Coming soon" and cannot be selected), then **Post now**, **Schedule** (date + time picker), or
  **Save as draft**.
- **Posts (`/posts`)** — every post in one list, with filter tabs and
  delete buttons.
- **Calendar (`/calendar`)** — month view; scheduled posts appear on
  their dates (amber = scheduled, green = posted). Click any day to
  open that day's panel: see its posts, edit title/caption/time/
  platforms inline, delete with confirmation, or add a post for that
  day (Create opens prefilled via `/create?date=YYYY-MM-DD`).
- **Real platform logos** — YouTube, TikTok, Instagram, Facebook, X and LinkedIn
  show their actual logo images everywhere (landing posters, Accounts
  cards, Create-post picker, post badges, calendar), not letter
  tiles. Images live in `public/platforms/` (X and LinkedIn logos
  drawn to match their brand marks), rendered by
  `src/components/PlatformIcon.tsx`.
- **Accounts (`/accounts`)** — the platform cards, with plan tags.
  **YouTube connects for real**: click Connect YouTube, choose the
  Google account that owns the channel, and approve
  `youtube.upload` + `youtube.readonly`. The callback exchanges the
  code server-side, reads the channel, and stores tokens only in an
  encrypted httpOnly cookie for this local preview (never
  localStorage, never sent to page JavaScript). Connected channel
  title/handle/subscribers/videos/views show on the card, Beam's
  analytics adapter reads recent-video statistics through
  `/api/youtube/channel`, and a **test-upload form** uploads one
  video (up to **2 GB** per video, streamed in 8 MB chunks
  through a Google resumable session so big files never load
  into server memory) with title/description/tags/
  privacy. Until Google audits Postbeam, YouTube may keep API
  uploads private even if Public is selected; the result reports
  the actual privacy status. Disconnect revokes access with Google.
  TikTok/Instagram/Facebook still show "Not connected" pending
  developer approval; X and LinkedIn show "Coming soon" (X paused
  while its per-post API costs are worked out so pricing stays
  fair; both included in Professional at launch).
- **Billing & plans (`/billing`)** — click the plan pill under your
  name in the sidebar (it glows on hover) or "Billing & plans" in
  the nav. Plans: **Free $0** (YouTube only, 10 scheduled posts/mo),
  **Basic $8/mo** (YouTube + TikTok, 100 posts/mo — first-timers pay
  **$1 for the first month** on monthly billing), **Creator $21/mo**
  (all 4 video platforms: YouTube, TikTok, Instagram, Facebook;
  unlimited posts), **Professional $50/mo** (the 4 video platforms
  plus team seats and advanced analytics; X & LinkedIn coming soon,
  included at launch). A **Monthly / Yearly toggle** sits above the
  cards: yearly billing saves **40%** (pay 60% of monthly x 12,
  billed once a year) — Basic **$57.60/year** ($4.80/mo), Creator
  **$151.20/year** ($12.60/mo), Professional **$360/year** ($30/mo).
  No slashed/list prices anywhere. Prices are single-sourced in
  `src/lib/plan.ts` (`pricePerMonth` + yearly helpers); the chosen
  plan and billing period persist in localStorage.
  Includes a comparison table and billing-history section.
  **Cancel flow:** paid plans get a "Cancel subscription" button
  (Manage subscription). Order: **reason survey** ("Why do you want
  to cancel?" — 10 radio reasons + optional Other text, stored
  locally as preview analytics) → retention offer if eligible →
  confirm. **Eligibility (Pristine's rule): Basic monthly only AND
  at least 2 successful payments** — month 1 ($1) *and* month 2
  ($8) both actually paid; if the second $8 was never paid, no
  offer pops up. The offer is **40% off the next month
  ($8 → $4.80)**, then back to $8/month. Payment history is
  modelled as `paymentsCount` in plan state with a clearly
  labelled preview simulate toggle on Billing ("paid 1 month" /
  "paid 2+ months", default eligible); Stripe invoice history
  replaces it later. Creator, Professional and Basic yearly go
  survey → plain confirm — **no retention discount**. Preview
  until Stripe applies the offer as a one-invoice coupon.
  **Payments are not connected yet** — the checkout is a labelled
  preview (card fields disabled, no charge, card numbers are never
  collected or stored); "Preview upgrade" just saves the plan in
  this browser so the UI updates. Stripe is the next step.
- **Profile (`/profile`)** — click your picture or name in the
  sidebar. Change your profile picture (shrunk to 256px and saved
  in the browser; remove it to return to the red Postbeam P), name,
  username, email, bio and timezone (default Africa/Lagos). Saves
  update the sidebar/dashboard immediately. There is no password
  section — sign-in is Google or Apple only. Instead: connected
  sign-in methods, notification toggles (post published / post
  failed / weekly summary), default posting preferences (default
  platforms + hashtags), and export-my-data. Sign out (preview) and
  delete account (honest note until real accounts exist) are in
  the danger zone.
- **Support (`/support`)** — "How can we help?" with a searchable
  FAQ (10 answers: scheduling, plans/prices, why platforms say
  "Not connected", Google/Apple sign-in with no password, profile
  picture/name, dark/light mode, cancel/refund, video-not-posting
  troubleshooting, TikTok/Instagram limits and X/LinkedIn coming soon), quick links
  to Billing/Accounts/Profile, and a contact-support form
  (category, subject, message, email prefilled from your profile).
  Submitting creates a ticket with a number like `PB-4832`, listed
  under "My tickets" with Open/Closed status, view-message and
  close-ticket buttons. **Honest limit:** there is no real support
  inbox yet — tickets are saved in this browser as a preview
  (`src/lib/support.ts`). Connecting email/a helpdesk is the next
  step; only that file changes.
- **Beam chat bot (bottom-right, every page)** — a floating Chat
  button with the red Postbeam P opens "Beam — Postbeam assistant":
  greeting, quick-reply chips (Pricing, Connect YouTube, Schedule
  a post, Talk to support), typing indicator, and answers with
  buttons to the right page. Beam is **rule-based** (keyword
  matching in `src/lib/bot.ts`, runs in the browser, no AI API
  and no cost) and honest about current limits — it never
  promises live posting or charging. Unknown questions get an
  apology plus a button to open a support ticket. The chat is
  remembered for the tab session. Later Beam can be upgraded to
  a real AI API by changing only `src/lib/bot.ts`.

- **✨ Suggest title & hashtags (Create post page)** — upload a
  video, click the red "✨ Suggest title & hashtags" button, and
  Beam loads for a moment ("Reading your video… Finding the
  hook… Writing titles…") then suggests **5 title options** in
  proven Shorts hook styles (curiosity, question, number, POV,
  wait-for-the-end), **8–12 hashtags**, and a **caption idea**.
  Each title/caption has a **Use** button that fills the form;
  hashtags can be copied or added straight to the caption, and
  **Regenerate** shuffles fresh options. **How it works today:**
  a smart local engine (`src/lib/suggest.ts`) reads the video
  file name plus any title/caption you typed, detects the topic
  (money, animals, food, travel, tech, fitness, comedy, story,
  education, music, sports, beauty, business), and mixes topic
  hashtags with platform hashtags (#fyp, #shorts, #reels, X and
  LinkedIn professional tags…).
  **Honest limit:** Beam does not truly watch the video yet —
  that needs a real AI vision API (API key + per-use cost).
  When that connection is made, only the inside of
  `src/lib/suggest.ts` changes; the page stays the same.

- **🎯 Best time to post (Create post page + Calendar ★)** — in
  the Schedule section Beam recommends the strongest upcoming
  slot (e.g. "Tue 22 Dec · 12:00 PM, Lagos time — 69/100") with
  reasons, plus 3 alternatives; **Use this time** fills the
  date/time picker in one click. Recommended days get a ★ on
  the Calendar. **How it works today** (`src/lib/bestTime.ts`):
  platform peak windows (lunch + evening scrolls per platform;
  X weekday mornings, LinkedIn Tue–Thu business hours) scored over the next 7 days in your
  Profile timezone, plus your own Postbeam history — slots near
  your usual posting hour score higher (consistency trains your
  audience), and slots within 2 hours of an already-scheduled
  post are pushed down so videos don't fight each other.
  **Honest limit:** Beam cannot study your channel's real
  engagement yet — that needs the Phase 2 platform connections.
  Then it can learn from your actual views per hour; only
  `src/lib/bestTime.ts` changes.

- **📊 Analytics page (`/analytics`) + channel-reading system
  (pre-installed)** — views, likes, comments, shares and reposts
  per post: summary cards, engagement rate, best-post highlight,
  views bar chart, per-post table sorted by views, platform
  filter. Posted posts also show a metric row (👁 ❤ 💬 ↗ 🔁) on
  Posts/Dashboard. **Architecture:**
  `connections.ts` (which accounts are linked) → adapters in
  `analytics.ts` (one per platform: account stats, recent posts,
  audience active hours) → `analyzePosts()` insights engine
  (weekday×hour heatmap, top posts, patterns) → best-time card
  + Analytics page. **YouTube's adapter is live**: after OAuth it
  calls the server route `/api/youtube/channel`, which reads the
  channel and recent-video statistics with the server-held token.
  The Analytics page now shows that live YouTube data at the top:
  subscribers, total views, video count, recent likes/comments/
  engagement, best recent video, and a latest-10 uploads table
  with a Refresh button. Other adapters honestly return
  "not connected" until their APIs
  land. Example posts still carry **labelled sample metrics**
  under a "Sample data" banner — never presented as real.
  **To activate another platform:** 1) finish its developer
  app + OAuth login (scopes: TikTok `user.info.basic` +
  `user.info.stats` + `video.list`; Instagram
  `instagram_basic` + `instagram_manage_insights`; Facebook
  `pages_read_engagement` + `read_insights`; X `tweet.read` +
  `tweet.write` + `users.read` + `offline.access`; LinkedIn
  `w_member_social` / `w_organization_social` +
  `r_organization_social`); 2) store OAuth
  tokens **server-side, encrypted — never in localStorage**;
  3) implement that platform's adapter fetch functions via a
  server route (browser never sees the token), mapping stats
  into `PostMetrics` (X replies→comments, LinkedIn
  reactions→likes; reposts/saves only where supported);
  4) record the connection in `connections.ts`; 5) add a
  daily background refresh (cron) so numbers stay fresh.
  Everything downstream — heatmap, best time, analytics page,
  metric rows — already works.

A few example posts are included the first time you open the app so the
dashboard and calendar are not empty. Delete them from the Posts page.

## Project structure (explained simply)

```
postbeam/
├── src/
│   ├── app/                  ← Pages. The folder name = the URL.
│   │   ├── layout.tsx        ← Root layout: fonts + dark theme only
│   │   ├── icon.jpg          ← Favicon (the Postbeam logo)
│   │   ├── (marketing)/      ← Route group: public pages, NO sidebar
│   │   │   └── page.tsx      ← Landing page     →  /
│   │   ├── (app)/            ← Route group: app pages, WITH sidebar
│   │   │   ├── layout.tsx    ← Adds the sidebar around app pages
│   │   │   ├── dashboard/page.tsx ← Dashboard   →  /dashboard
│   │   │   ├── create/page.tsx    ← Create post →  /create
│   │   │   ├── posts/page.tsx     ← All posts   →  /posts
│   │   │   ├── calendar/page.tsx  ← Calendar    →  /calendar
│   │   ├── analytics/page.tsx ← Analytics   →  /analytics
│   │   │   ├── accounts/page.tsx  ← Accounts    →  /accounts
│   │   │   ├── billing/page.tsx   ← Plans       →  /billing
│   │   │   ├── profile/page.tsx   ← Profile     →  /profile
│   │   │   └── support/page.tsx   ← Support     →  /support
│   │   └── globals.css       ← Global styles (Tailwind lives here)
│   ├── components/           ← Reusable UI pieces
│   │   ├── Sidebar.tsx (nav + profile chip + theme toggle)       ← Left navigation
│   │   ├── ChatWidget.tsx    ← Beam chat bot (bottom-right, every page)
│   │   └── ui.tsx            ← Badges, cards, buttons used everywhere
│   └── lib/                  ← Logic (not UI)
│       ├── types.ts          ← Data shapes + the platform list
│       ├── store.ts          ← Saving/loading posts (localStorage now,
│       │                        database in Phase 2 — only this file changes)
│       ├── usePosts.ts       ← React hook pages use to read posts
│       ├── plan.ts           ← Free/Basic/Creator/Professional plans
│       ├── usePlan.ts        ← Hook: current plan, live updates
│       ├── profile.ts        ← Saved profile (name, picture, …)
│       ├── useProfile.ts     ← Hook: current profile, live updates
│       ├── support.ts        ← Support tickets (localStorage preview;
│       │                        email/helpdesk connection is next)
│       ├── bot.ts            ← Beam's rule-based brain (keyword answers;
│       │                        upgrade to an AI API later)
│       ├── suggest.ts        ← Title + hashtag suggestions from the
│       │                        file name/topic (AI vision API later)
│       ├── bestTime.ts       ← 🎯 Best time to post (platform peaks +
│       │                        your history; channel data in Phase 2)
│       ├── connections.ts    ← Which accounts are linked (no tokens!)
│       └── analytics.ts      ← 📊 Channel-reading system: adapters,
│                                insights engine, per-post metrics
├── package.json              ← Project info + the npm commands above
└── README.md                 ← This file
```

Key ideas to learn from the code (comments explain each file):

- **File-based routing** — in Next.js, `src/app/(app)/calendar/page.tsx`
  automatically becomes the `/calendar` page.
- **Components** — small functions that return UI, reused everywhere
  (`src/components/ui.tsx`).
- **State (`useState`)** — form inputs whose values live in variables
  (`src/app/(app)/create/page.tsx`).
- **Types** — TypeScript descriptions of your data, so mistakes are
  caught before the app runs (`src/lib/types.ts`).
- **Separation of concerns** — UI in `app/` + `components/`, data logic
  in `lib/`. When we add real APIs, only `lib/` changes.

## Roadmap

### Phase 1 — this MVP ✅
Dashboard, create/schedule flow, calendar, accounts page, posts saved
in the browser.

### Phase 2 — real platform connections
Each platform needs a **developer account + app approval** before it
lets a tool publish for you. Planned order (easiest first):

1. **YouTube** — [YouTube Data API v3](https://developers.google.com/youtube/v3).
   Google Cloud project + API + OAuth connection, channel reading
   and direct test upload are built. Remaining: Google audit so
   public API uploads are not locked private, cloud storage +
   scheduler for automatic queued publishing, and moving tokens
   from the encrypted preview cookie into the member database.
2. **Facebook + Instagram** — one [Meta developer app](https://developers.facebook.com)
   covers both (Graph API). OAuth connection is built (Accounts page);
   remaining: Meta App Review for publishing permissions so public
   members can connect/post, plus cloud storage + scheduler.
3. **TikTok** — [Content Posting API](https://developers.tiktok.com).
   Login Kit OAuth connection is built (Accounts page); remaining:
   TikTok audit before public members can connect and posts can go
   public automatically, plus cloud storage + scheduler.
4. **LinkedIn (coming soon)** — [LinkedIn developer app](https://www.linkedin.com/developers)
   + approval for posting permissions (`w_member_social` for your
   profile, `w_organization_social` for a Company Page you manage).
   Paused for now; included in Professional at launch. The
   analytics/connection code is already installed.
5. **X (coming soon)** — [X developer account](https://developer.x.com) + app with
   posting access (`tweet.write`). **Paused on purpose:** X API
   charges per post (more for posts with links), so Pristine paused
   X while costs are worked out so pricing stays fair and the
   budget is not drained. Included in Professional at launch; the
   analytics/connection code is already installed.

Phase 2 also needs:

- **Cloud storage for videos** (e.g. Supabase Storage or S3) — right
  now only the video's file *name* is saved; the file itself stays on
  your computer.
- **A database** (e.g. Supabase/PostgreSQL) replacing localStorage, so
  posts exist beyond one browser. Only `src/lib/store.ts` changes.
- **A background scheduler** (a small server job that checks every
  minute for posts whose time has come and publishes them).
- **Hosting on Cloudflare** (chosen — see "Deploying to Cloudflare"
  below) so it runs when your computer is off.

### Phase 3 — nice extras
Analytics per post, best-time-to-post suggestions, multiple accounts
per platform, caption templates, and a public PristinesFilm page.

## Notes

- Working name: **Postbeam** — rename it anytime in
  `src/app/layout.tsx` and `src/components/Sidebar.tsx (nav + profile chip + theme toggle)`.
- YouTube can connect locally once `.env.local` contains the Google
  keys. Nothing is deployed yet; this runs only on your computer
  until you deploy it to Cloudflare (guide below).

## Professional polish (December 2026)

- **Privacy (`/privacy`) + Terms (`/terms`)** — plain-English summary
  plus full sections: Google/Apple sign-in (no passwords), connected
  platform + analytics data, Stripe payments (not yet connected),
  X/LinkedIn coming soon, deletion via Support. Effective Dec 2026.
  ⚠️ Have a lawyer review both before public launch / charging money.
- **Landing** — "Why creators switch" benefit cards (no fake
  testimonials or user counts), platform logo row, 6-question FAQ,
  rich footer (Product/Company/Legal + social placeholders). Poster
  cards unchanged — videos will be added to each poster later.
- **Status (`/status`)** — systems + platform connection status,
  honest preview labels, last-checked time.
- **Link-in-bio (`/u/<handle>`, e.g. `/u/pristine`)** — avatar, bio,
  platform buttons from Profile social handles, latest posted
  videos. Preview: reads this browser's profile/posts.
- **Onboarding checklist** (Dashboard) — connect channel, first
  post, schedule, AI suggestions, choose plan; progress bar,
  dismissible. **Empty states** with CTAs across Posts/Dashboard/
  Calendar/Analytics. **Toasts** confirm saves/schedules/tickets.
- **Keyboard shortcuts** — `C` create, `D` dashboard, `P` posts,
  `?` shortcuts modal (ignored while typing).
- **Bulk upload (`/create/bulk`)** — drag & drop many videos at
  once (or click to browse), editable titles, shared
  caption/first comment/platforms, staggered schedule. The YouTube
  test upload on Accounts accepts drag & drop too; non-video files
  are rejected with a clear message everywhere.
- **Calendar drag-and-drop** — drag a scheduled chip to another day.
  Clicking a day opens its posts to edit/delete/add.
- **Upgrade pop-up** (`src/components/UpgradeModal.tsx`) — clicking a
  platform your plan lacks (in Calendar edit, Create, Bulk or Profile
  defaults) pops up which plan unlocks it, prices and included
  platforms, with an Upgrade button to Billing. Removing a platform
  always works; re-adding it is gated. X/LinkedIn show a matching
  "Coming soon — included in Professional at launch" pop-up.
- **Caption templates** (`src/lib/templates.ts`) — save/insert/
  rename/delete reusable captions + hashtag groups on Create.
- **First comment** field on Create, stored on the post; auto-posting
  activates with platform connections.
- **Team seats (Professional)** — invite by email with roles on
  Profile; preview only, invites send when backend/email connect.
- **Weekly report** — Analytics summary card + email preview modal;
  emails send when backend connects.
- **Referral** — Billing card with `postbeam.com/?ref=<username>`
  copy link and a reward table; landing shows an invited-by banner
  and stores the ref. Reward = 1 month free one tier below the
  friend's plan, Creator/Professional only (Creator plan ->
  Basic plan free; Professional plan -> Creator plan free;
  inviting a Basic subscriber earns nothing; that one month extends
  the inviter's plan if already higher), earned ONLY ONCE per
  invited member on their first paid subscription — renewals
  don't earn another reward. Cap: maximum ONE active reward
  month at a time — even 10 Professional subscribers in one
  month earn only one free Creator month, extras don't bank/
  stack; after it ends, a new friend's first subscription
  can earn another. Mapping lives in `REFERRAL_REWARDS`
  in `src/lib/plan.ts`. Tracking/rewards activate with accounts
  + payments (applied as a free month/coupon).
- **Billing** — Creator "Most popular" badge, emphasised on yearly.
- **Admin owner panel (`/admin`) — OWNER ONLY** — overview cards
  (members, MRR preview, referrals), plan-distribution CSS bars,
  cancel-reason breakdown, members table and recent support
  tickets. Members NEVER see Admin: no sidebar/footer link, and
  `/admin` shows only a locked "Owner area" screen with no data.
  The only way in is signing in with Google as the owner email
  **`postbeamhq@gmail.com`** (`OWNER_EMAIL` in `src/lib/owner.ts`,
  overridable with `POSTBEAM_OWNER_EMAIL`), checked server-side.
  The old `/admin?owner=1` preview unlock was removed at the
  owner's direction and its browser flag is cleared on load.
  Member/revenue numbers are SAMPLE data, labelled "Sample
  preview"; posts, tickets, the last cancel-survey answer and
  your own member row are real local data, labelled as such.
  Real numbers arrive with accounts + Stripe + database.
- **PWA (installable app)** — completed manifest (`src/app/manifest.ts`:
  192/512 + maskable icons in `public/`, standalone, opens `/dashboard`),
  service worker (`public/sw.js`, production only) with an offline
  fallback page (`/offline`), and an install prompt card
  (`src/components/PwaPrompt.tsx`, dismiss remembered). Browsers only
  offer install on HTTPS (or localhost) — hosting unlocks it publicly.
- **Cookie consent banner** (`src/components/CookieConsent.tsx`) —
  accept/decline, remembered in localStorage, links to Privacy.
  Essential storage only today; no tracking cookies.
- **Changelog (`/changelog`)** — "What's new" timeline, footer-linked
  under Company. Add a dated block in the page file per release.
- **Security (`/security`)** — plain-English sign-in/tokens/permissions/
  Stripe/export explanation, footer-linked under Legal.
- **Data export** — Profile → "Export my data" downloads JSON with
  profile, posts, plan, caption templates, support tickets and team.

## Connecting YouTube locally

1. In Google Cloud Console, use the **Postbeam** project, enable
   **YouTube Data API v3**, keep the OAuth app in Testing, and add
   your own Google account under **Audience → Test users**.
2. The Web OAuth client must contain this exact redirect URI:
   `http://localhost:3000/api/auth/youtube/callback`
3. In the Postbeam folder, create `.env.local` (copy
   `.env.example`) and fill in privately:

   ```bash
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   YOUTUBE_CLIENT_ID=your-client-id
   YOUTUBE_CLIENT_SECRET=your-new-client-secret
   ```

   Never paste the secret into chat, screenshots or GitHub. If a
   secret is ever exposed, create a replacement in Google Cloud
   and delete/disable the exposed one before using Postbeam.
4. Restart `npm run dev`, open **Accounts**, click
   **Connect YouTube**, choose the account that owns the channel,
   and approve access.
5. Use the test-upload form with **Private** first. Google may
   keep API uploads private until Postbeam passes its audit.

## Connecting Facebook + Instagram (Meta)

One Facebook Login links both: your Facebook Page and the
Instagram professional account linked to that Page. Do these
steps one at a time.

> 🔒 Secret warning first: the Meta **App Secret** must never be
> screenshot or pasted into chat/GitHub. It goes only in
> `.env.local` locally, or your host's environment variables live.

1. Go to **developers.facebook.com** → **My Apps** → **Create App**.
   Choose the app type that includes **Facebook Login** (Consumer /
   "Authenticate and request data from users" style), name it
   **Postbeam**, and create it with your Postbeam email.
2. In the app dashboard, add the **Facebook Login** product.
3. Facebook Login → **Settings** → **Valid OAuth Redirect URIs** —
   add BOTH lines exactly, then Save:
   - `http://localhost:3000/api/auth/meta/callback`
   - `https://www.postbeamhq.com/api/auth/meta/callback`
4. Also add **Instagram** product / Graph API permissions your app
   offers for: `pages_show_list`, `pages_manage_posts`,
   `pages_read_engagement`, `instagram_basic`,
   `instagram_content_publish`, `business_management`.
5. Make sure your Instagram is a **professional (Creator/Business)
   account linked to your Facebook Page** (Meta Business Suite →
   Settings → Instagram accounts).
6. App Settings → **Basic**: copy the **App ID** and **App Secret**
   privately into `.env.local` (and live host env vars):
   `META_APP_ID=...` and `META_APP_SECRET=...`.
7. Restart `npm run dev`, open **Accounts**, click
   **Connect Facebook + Instagram**, sign in on Meta's page, and
   tick your Page + Instagram account on the approval screen.
8. **App Review (for public members):** until Meta approves the
   publishing permissions, only people with a role on the app
   (admins/developers/testers — add testers under App Roles) can
   connect. Submit for review with a screencast of the connect +
   posting flow before opening to members.

## Connecting TikTok

> 🔒 Secret warning first: the TikTok **Client Secret** must never
> be screenshot or pasted into chat/GitHub. It goes only in
> `.env.local` locally, or your host's environment variables live.

1. Go to **developers.tiktok.com** → log in → **Manage apps** →
   **Connect an app** (create app), name it **Postbeam**.
2. Add the **Login Kit** product and the **Content Posting API**
   product to the app.
3. Login Kit settings → **Redirect URI** — add BOTH lines exactly:
   - `http://localhost:3000/api/auth/tiktok/callback`
   - `https://www.postbeamhq.com/api/auth/tiktok/callback`
4. Request scopes: `user.info.basic`, `video.publish`,
   `video.upload`.
5. Copy the **Client Key** and **Client Secret** privately into
   `.env.local` (and live host env vars):
   `TIKTOK_CLIENT_KEY=...` and `TIKTOK_CLIENT_SECRET=...`.
6. Restart `npm run dev`, open **Accounts**, click
   **Connect TikTok**, and approve on TikTok's own page.
7. **Audit (for public members):** until TikTok audits Postbeam's
   Content Posting API access, only app admins/testers can connect
   and API posts may be forced **private**. Submit the app for
   review/audit before opening to members.


## Deploying to Cloudflare

Postbeam is prepared for **Cloudflare Workers** using the OpenNext
adapter (`@opennextjs/cloudflare` + `wrangler`, config in
`wrangler.jsonc` and `open-next.config.ts`). This runs the full
Next.js app — pages, dynamic routes like `/u/[handle]`, and future
API routes (e.g. the YouTube OAuth callback) — on Cloudflare, with
HTTPS included. That HTTPS is what Meta/TikTok require for their
API reviews.

### One-time setup

1. Create a free account at **dash.cloudflare.com** using the fresh
   dedicated Postbeam email (2-step verification on).
2. Install dependencies once: `npm install`.

### Option A — deploy from your computer (simplest first deploy)

```bash
npx wrangler login   # opens browser, approve access
npm run deploy       # builds with OpenNext, uploads to Cloudflare
```

Cloudflare gives you a live URL like
`https://postbeam.<your-subdomain>.workers.dev`.

Preview the Worker locally before deploying: `npm run preview`.

### Option B — auto-deploy from GitHub (best long-term)

1. Push this project to a GitHub repository.
2. Cloudflare dashboard → **Workers & Pages → Create → Import a
   repository** → pick the repo.
3. Build command: `npx opennextjs-cloudflare build`
   Deploy command: `npx opennextjs-cloudflare deploy`
4. Every push to the main branch then deploys automatically.

### Environment variables & secrets

- Copy `.env.example` to `.env.local` for local development.
  `.env.local` is git-ignored — never commit or share it.
- On Cloudflare: dashboard → Workers & Pages → **postbeam** →
  Settings → **Variables and Secrets**. Add `NEXT_PUBLIC_SITE_URL`
  (your live URL), `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`
  and a long random `POSTBEAM_TOKEN_SECRET` (mark both secrets as
  **Secret**, not plain text).
- When the YouTube callback goes live, add the production redirect
  URI in Google Cloud too:
  `https://<your-domain>/api/auth/youtube/callback`.

### Custom domain

Buy/transfer the domain in Cloudflare (Registrar), then dashboard →
postbeam → Settings → **Domains & Routes → Add custom domain**.
HTTPS certificates are automatic and free. Update
`NEXT_PUBLIC_SITE_URL` to the domain afterwards.

### Free plan notes (honest limits)

- Workers free plan: generous request allowance for a launch
  (100,000 requests/day at time of writing — check current limits
  in the dashboard), 10ms CPU per request on free tier; the paid
  Workers plan ($5/month) raises CPU limits when traffic grows.
- Video files still need cloud storage (Phase 2) — Workers is not
  file storage. Cloudflare R2 is the natural fit later.
- The background scheduler can later run as a Cloudflare Cron
  Trigger on the same Worker.
