// Single source for the changelog: add new entries at the TOP of this list
// and they appear on /changelog and in the landing-page floating overlay.
export interface ChangelogEntry {
  date: string;
  title: string;
  tag: "New" | "Improved";
  points: string[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    date: "2 January 2027",
    title: "Manage subscription moved below Billing history",
    tag: "Improved",
    points: [
      "On Billing, the Manage subscription section now sits under your Billing history, so plan cards come first. Cancelling works exactly as before, including the new chat-with-support step.",
    ],
  },
  {
    date: "2 January 2027",
    title: "Thinking of cancelling? Chat with support first",
    tag: "Improved",
    points: [
      "Cancelling now offers a chat with Postbeam support before you go: after the quick reason survey, tap Chat with support and tell us what price you're comfortable with — we'll see what we can do to keep you.",
      "Your plan stays active while you chat and nothing is cancelled unless you choose to continue cancelling. Cancel anytime still works exactly as before.",
    ],
  },
  {
    date: "2 January 2027",
    title: "Lower plans show your current subscription",
    tag: "Improved",
    points: [
      "On Billing, plans below the one you subscribe to now show disabled with “Currently subscribed to” your plan — for example, a Creator member sees Starter and Free disabled. No accidental checkout or cancel from a lower plan card.",
      "Your current plan, upgrades to higher plans, and Cancel subscription in Manage subscription all work as before.",
    ],
  },
  {
    date: "2 January 2027",
    title: "Integrations tab",
    tag: "New",
    points: [
      "The menu now has Integrations, right after Accounts — for external apps like CutX that send videos to Postbeam.",
      "See what's connected, what it can do, when it was last used, and disconnect it anytime. Connect CutX from inside CutX: finish your edit, choose Publish to Postbeam, then approve the connection here.",
    ],
  },
  {
    date: "1 January 2027",
    title: "Flexible bulk schedule timing",
    tag: "Improved",
    points: [
      "Bulk upload stagger now accepts minutes, hours, days or weeks — for example one post every 30 minutes, 2 hours, 1 day or 1 week — with quick-pick presets and a preview of first and last post times.",
    ],
  },
  {
    date: "1 January 2027",
    title: "Bulk upload is Pro only",
    tag: "Improved",
    points: [
      "Bulk upload links now show only to Pro members (including owner and granted Pro), and the server rejects bulk submissions from other plans.",
    ],
  },
  {
    date: "1 January 2027",
    title: "150 free X credits with Pro",
    tag: "Improved",
    points: [
      "Pro now simply includes 150 free X credits, granted once when you go Pro — the compare table and Billing just say 150 free. Existing credit balances are unchanged.",
    ],
  },
  {
    date: "1 January 2027",
    title: "Snapchat coming soon",
    tag: "Improved",
    points: [
      "Snapchat now shows Coming soon and is locked on the landing page, Accounts, Create, Bulk, Billing and plans — just like X. It cannot be connected or selected yet.",
      "Snapchat will be included in Pro at launch, for Stories and Spotlight on a Public Profile once Snapchat approves Postbeam.",
    ],
  },
  {
    date: "1 January 2027",
    title: "Apple sign-in message shortened",
    tag: "Improved",
    points: [
      "Clicking Continue with Apple now simply says “Apple sign-in is coming soon”.",
    ],
  },
  {
    date: "1 January 2027",
    title: "Prices no longer flicker between currencies",
    tag: "Improved",
    points: [
      "Billing and the checkout window now wait for your currency to be detected before showing prices, so they no longer flash another currency (for example naira) before settling on yours.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Postbeam branding on checkout",
    tag: "Improved",
    points: [
      "Flutterwave checkout now carries the Postbeam logo and name with our support email postbeamhq@gmail.com in the payment description, so it is clear who you are paying.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Cleaner checkout",
    tag: "Improved",
    points: [
      "The payment option in Billing now simply says Flutterwave — the explanation box underneath it has been removed, so checkout shows just the plan, the price and the pay button.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Payments switch to Flutterwave",
    tag: "New",
    points: [
      "All Postbeam payments now run through Flutterwave in every region — pay by card in your regional currency (Nigeria Starter ₦1,600 first month, then ₦12,400/month) and your plan auto-renews until you cancel in Billing. AUD/INR fall back to USD card checkout.",
      "X credit packs also check out through Flutterwave in your regional currency. Existing paid periods are honoured until they end.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Nigeria auto-renew with Paystack",
    tag: "New",
    points: [
      "Nigeria can now subscribe by Nigerian card with Paystack and the plan auto-renews in naira — Starter ₦1,600 first month, then ₦12,400/month; Creator ₦32,600/month; Pro ₦77,500/month; yearly ₦89,300 / ₦234,400 / ₦558,000. Cancel anytime in Billing and keep your plan until the paid period ends; update your card from Billing too.",
      "Nigeria plan checkout is Paystack only — no Bachs option — so every Nigerian subscription auto-renews until cancelled. The checkout summary is kept clean, without repeating the cancel note already shown on the Paystack option.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Pay in your regional currency",
    tag: "New",
    points: [
      "Pay in your own currency: Nigeria in naira by Nigerian card, bank transfer or OPay (Starter first month ₦1,600, then ₦12,400/month), Ghana/Kenya/Tanzania/Uganda/Rwanda/Malawi/Zambia and CFA regions by mobile money, and UK/Europe/Canada/Australia by card in GBP/EUR/CAD/AUD — exactly the regional price shown, no US card and no dollar conversion. Currencies Bachs does not collect yet (like ZAR and INR) clearly fall back to USD card checkout.",
      "Bachs auto-renews USD card subscriptions only, so a regional payment covers one month or one year and you pay again in Billing to renew (renewing early extends your plan). X credit packs can also be bought in your regional currency.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Checkout page fix",
    tag: "Improved",
    points: [
      "Fixed the Bachs payment page showing “Something went wrong” for accounts whose saved payment record came from the old test mode: checkout now checks the saved record exists in live mode and uses your email instead if it does not, so the payment page loads normally. Nothing was charged by the broken page.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Professional feature icons",
    tag: "Improved",
    points: [
      "The homepage feature cards now use polished, detailed icons in Postbeam red — upload, scheduling, calendar, platforms, best-time suggestions, hashtags and your weekly view — instead of plain text symbols, in light and dark mode.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Save 40% with yearly plans",
    tag: "New",
    points: [
      "A long blue yearly-plans banner, compact on phones, now sits at the top of the homepage and on your Dashboard above Beam insights: pay yearly and save 40% with one payment for the whole year. The Get 40% off button opens Billing with yearly already selected. There is no dismiss button — the banner only stops showing once you subscribe to a yearly plan, and it shows on desktop and phone alike.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Colour-coded Dashboard cards",
    tag: "Improved",
    points: [
      "The four Dashboard cards now each carry their own highlight colour on the write-up: Scheduled amber, Posted green, Drafts violet and Connected accounts blue — easier to scan at a glance on phone and desktop, in light and dark mode.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Subscription dates in Admin",
    tag: "Improved",
    points: [
      "Admin now shows when every member's plan renews or ends right in the member list — paid plans show their renewal date (or the date access ends if cancelled), granted plans show granted-until, referral rewards show referral-until, and Free shows —.",
      "Opening a member shows the full dates: subscription start, current period end, next billing or cancelled access-end date, granted until and referral until. Dates come from Bachs and backfill automatically if a webhook was missed.",
    ],
  },
  {
    date: "31 December 2026",
    title: "New payment success page",
    tag: "Improved",
    points: [
      "After paying, you now land on a proper success page: payment confirmed, your plan active, the amount and next billing date, and one tap to connect your accounts — on phone and desktop.",
      "While Bachs is still confirming, the page says so honestly and updates itself the moment your plan or X credits land. No need to refresh, and never pay twice.",
    ],
  },
  {
    date: "31 December 2026",
    title: "Stuck credit-purchase notice fixed",
    tag: "Improved",
    points: [
      "If an old test-mode X-credit checkout was still showing \u201cConfirming your purchase\u201d in Billing after payments went live, it now clears itself with a clear message — your balance is unchanged and nothing was charged for it.",
      "\u201cCheck now\u201d always answers now: checking, confirmed, still confirming, or cleared, instead of appearing to do nothing. Dismiss also confirms the notice is gone.",
    ],
  },
  {
    date: "30 December 2026",
    title: "Live payments launch: plans reset to Free",
    tag: "Improved",
    points: [
      "Postbeam payments are now live. Plans that came from sandbox test payments have been reset to Free for everyone except the owner, so a paid plan now only comes from a real payment or a plan granted by Admin. Admin-granted plans and referral rewards were kept.",
      "Your account, connected platforms and posts are unchanged. Upgrade anytime from Billing — Starter still starts at $1 for the first month.",
    ],
  },
  {
    date: "30 December 2026",
    title: "Lighter background refresh",
    tag: "Improved",
    points: [
      "Postbeam now checks for updates less often in the background, so it stays inside its free hosting limits: X-credit balance every minute (still instant when you return to the tab, and fast while a purchase is confirming), support and Admin tickets every minute, and your posts every 5 minutes when nothing is due — tightening to every minute around a scheduled or publishing post. Hidden tabs no longer poll.",
      "Scheduled posts still fire on time server-side with Postbeam closed; this only slows how often an open page re-checks.",
    ],
  },
  {
    date: "30 December 2026",
    title: "CutX partner API: publish from your editor",
    tag: "New",
    points: [
      "Editors like CutX can now connect to Postbeam: the creator approves the connection on Postbeam, then the editor uploads the finished video with its title, caption and hashtags, creates a draft, and publishes instantly or schedules it — with per-platform status, links and errors back through the API or a signed webhook.",
      "Partner keys are created by the owner in Admin (shown once, stored hashed, revocable, rate-limited); members approve each app themselves and can revoke it in Profile → Connected apps. Plan limits, connected-account checks, TikTok private-until-audit and Facebook profile manual-share all apply exactly as in Postbeam. Developer docs live at /developers.",
    ],
  },
  {
    date: "30 December 2026",
    title: "Videos auto-delete from storage after posting",
    tag: "Improved",
    points: [
      "Postbeam now frees storage automatically: the stored video is deleted as soon as a scheduled or Bulk post finishes — posted, partially posted after retries, or finally failed — and Post-now staging copies are deleted right after posting.",
      "Your post record stays in Posts, Calendar and Dashboard with its title, caption, date, platforms, status, platform links and small cover thumbnail — only the large video file is deleted. Files are kept only while a post is scheduled, publishing or retrying, or while a Facebook manual-share package is waiting (until shared, dismissed or 30-day expiry). An automatic sweep every 6 hours also removes abandoned uploads older than 24 hours from Cloudflare R2 and legacy Vercel Blob, and Admin shows the auto-delete policy and last cleanup.",
    ],
  },
  {
    date: "30 December 2026",
    title: "Connect reminder for new members",
    tag: "New",
    points: [
      "New members who have not connected any account get one gentle reminder about a day after joining: your first post is waiting, connecting is safe through each platform's official login, and fixes for the common stuck points. It sends once only, never to existing members, and never if you already connected something.",
      "Email sending switches on once the final email key is added; until then the reminder waits safely and nobody is skipped or emailed twice.",
    ],
  },
  {
    date: "30 December 2026",
    title: "Welcome email for new members",
    tag: "New",
    points: [
      "New members now get a welcome email from Pristine, Founder & CEO: connect your accounts, why connecting is safe (official platform login, Postbeam never sees your password), and fixes for the three common stuck points. It sends once per member, never twice, and replies go to support.",
      "Welcome email is for new members only — existing members will not be emailed. The sending domain is verified; sending switches on once the final email key is added, and members who join before then receive it on a later sign-in after setup.",
    ],
  },
  {
    date: "30 December 2026",
    title: "Clearer FAQ, contact and refund policy",
    tag: "Improved",
    points: [
      "Landing FAQ answers are complete and current: plans and $1 first month, Google-approved YouTube, TikTok private posts during its audit, Instagram/Facebook tester limits during Meta review, Facebook profile manual share vs Page automatic, server-side scheduling, X/Snapchat coming soon, cancellation and refunds.",
      "New public Contact page and support email postbeamhq@gmail.com in the footer, so help is easy to find without signing in. Signed-in members can still open tracked Support tickets.",
      "New public Refund policy page linked from the footer, Terms and Billing: cancel anytime and keep the plan to period end, no refund for the current period, billing errors refunded, other requests reviewed case by case.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Dashboard now requires sign-in",
    tag: "Improved",
    points: [
      "Removed the dashboard preview link. Dashboard, Create, Bulk, Accounts, Calendar, Posts, Billing, Analytics, Referrals, Support and Profile now redirect signed-out visitors to sign in first — no app preview without an account. Public pages like the landing page, changelog, status, privacy and terms stay open.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Copyright line in the footer",
    tag: "Improved",
    points: [
      "The footer now ends with a centered copyright line — © Postbeam. All rights reserved. — with the year updating automatically. It shows on the landing, legal, status and changelog pages, link-in-bio pages and Admin.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Faster, bigger video storage ready (Cloudflare R2)",
    tag: "Improved",
    points: [
      "Postbeam video storage can now run on Cloudflare R2 free 10 GB instead of Vercel Blob free 1 GB, so big videos no longer fill storage and pause uploads. It switches on automatically once the owner adds the R2 keys in Vercel; until then uploads keep working as before.",
      "Large videos upload browser-direct in parallel parts with progress and automatic retry of a dropped part — much faster for files like 443 MB. Scheduled, Bulk, Post now, Instagram staging, thumbnails and Facebook manual-share packages all use the new storage; downloads come straight from storage at full speed.",
      "Videos already stored keep working exactly as they are, including pending Facebook manual shares. Stored copies are still deleted after publishing or when a manual share is shared, dismissed or expires.",
      "Admin now shows video storage usage against the free limit, with a safe orphaned-file cleanup that never touches scheduled or manual-share videos.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Large YouTube uploads no longer die on a dropped connection",
    tag: "Improved",
    points: [
      "A big video (like 443 MB) could fail on YouTube with a bare \u201cterminated\u201d error when one upload chunk\u2019s connection dropped. Postbeam now asks YouTube how many bytes it actually received, resends only the missing part, and retries with backoff — for Post now and scheduled posts.",
      "If YouTube still refuses after several retries, the error now says where it stopped and why, instead of just \u201cterminated\u201d.",
      "A post that landed on some platforms no longer shows Failed while another platform retries or Facebook waits for its manual share — it shows Partially posted or Ready to share, with the exact result per platform.",
      "Scheduled posts now publish in the background the moment they are due, even with Postbeam closed: the wake-up ping returns instantly and publishing continues server-side, platforms upload in parallel, and a second free wake-up runs every 5 minutes as backup.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Balanced account cards on Accounts",
    tag: "Improved",
    points: [
      "On Accounts, your profile picture now sits on the left with your name, followers and posts/videos beside it on the same line — Instagram, Facebook, YouTube and TikTok cards all balance the same way instead of the write-up dropping below the picture.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Cleaner Facebook card on Accounts",
    tag: "Improved",
    points: [
      "The long blue Profile manual share explanation box is gone from the Facebook card on Accounts. Profile manual share now shows once, highlighted at the top of the card beside Connected.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Snapchat locked as Coming soon, like X",
    tag: "Improved",
    points: [
      "Snapchat now shows Coming soon and is locked everywhere — Accounts, Create, Bulk, Billing and the landing page — just like X. No setup instructions are shown.",
      "X and Snapchat will both be included in Pro at launch.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Posting settings moved to Create post",
    tag: "Improved",
    points: [
      "Accounts is now only for connecting: neat two-per-row cards with status, followers and videos/posts counts where the platform shares them, and connect/reconnect/disconnect. The YouTube upload form and TikTok post form no longer live there.",
      "Create post and Bulk now carry the full YouTube settings when YouTube is ticked: description (blank uses your caption), tags, Shorts or Long-form, and privacy — Public by default. They apply to Post now and to scheduled posts.",
      "TikTok privacy, comments/Duet/Stitch and commercial disclosure stay in Create and Bulk, exactly as before.",
      "Instagram shows followers and posts; a Facebook Page shows followers and videos. A Facebook profile without a Page says counts need a Page instead of showing a made-up number.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Facebook profile manual share + Page automatic",
    tag: "New",
    points: [
      "Facebook now has two paths: with a Page, Postbeam posts to the Page automatically; without a Page, Postbeam prepares a manual share for your personal profile — Share video, Download, Copy caption and Open Facebook — because Meta does not allow apps to auto-post personal profiles.",
      "No Page no longer blocks Create or Bulk. The Facebook button shows Profile (manual share) or your Page name (automatic), and with several Pages unchosen you can pick a Page in Accounts or use profile manual share.",
      "Manual shares are honest: Ready to share on Dashboard, Posts and Calendar, never Posted until you tap Mark shared. Scheduled profile posts become ready at their time while other platforms publish automatically; the video is kept privately for 30 days until shared or dismissed.",
    ],
  },
  {
    date: "29 December 2026",
    title: "Facebook popup now tells the real problem",
    tag: "Improved",
    points: [
      "If your Facebook account is connected but has no Page yet, Create and Bulk now say \"Facebook is connected — no Page yet\" with the next step, instead of wrongly saying Facebook has not been connected. Postbeam posts to Facebook Pages, not personal profiles.",
      "With several Pages and none chosen, the popup asks you to choose your posting Page in Accounts. An expired connection on any platform now says it needs reconnecting. Truly disconnected platforms still say not connected, with Connect and Uncheck.",
      "Connection checks now also read your saved connection on the server, so signing in on a new browser still shows your connected accounts instead of asking you to connect again.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Snapchat prepared for Pro (coming soon)",
    tag: "New",
    points: [
      "Snapchat is prepared for Pro members for launch — Stories and Spotlight on a Public Profile, once Snapchat approves Postbeam.",
      "Snapchat is locked as Coming soon for now, like X, and cannot be connected or selected yet. It will be included in Pro at launch.",
      "X stays coming soon and on hold.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Plans can be given for a limited time",
    tag: "New",
    points: [
      "Postbeam can now give a member Starter, Creator or Pro for a set time — 1 week, 2 weeks, 1, 2, 3 or 6 months, 1 year, a custom number of days or date, or with no expiry. The grant can be extended, changed or removed at any time.",
      "Admin member details no longer show Account credits — only X credits remain there.",
      "When the time runs out, the member automatically returns to their previous paid, referral or Free plan. A granted plan never replaces or cancels a paid subscription, and members see honestly in Billing and on the Dashboard which plan they are on and until when.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Simpler credits in Billing",
    tag: "Improved",
    points: [
      "Removed the Account credits box from Billing — plans can be granted directly, so Billing now shows only your X credits, credit packs and credit purchase activity before the invite-a-creator box.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Credit purchase amounts convert accurately",
    tag: "Improved",
    points: [
      "Fixed Credit purchases & activity showing a wrong amount in some currencies (for example a 200-credit pack appearing as \u20ac28,011.70): purchase amounts now convert from the real pack price, so 100/200/500 credits show \u20ac9.20 / \u20ac18.40 / \u20ac46.00 in euros and \u20a615,500 / \u20a631,000 / \u20a677,500 in naira, updating accurately when you change currency. Billing history amounts convert the same way.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Currency dropdown readable in dark mode",
    tag: "Improved",
    points: [
      "Fixed the currency selector's dropdown list showing dark, unreadable options in dark mode — every currency now shows clearly in both dark and light mode, and the same fix covers Postbeam's other dropdowns.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Credit purchases confirm properly in test mode",
    tag: "Improved",
    points: [
      "Fixed credit-pack purchases staying on \u201cConfirming\u2026\u201d: Postbeam now reads Bachs' payment confirmation correctly and adds your credits exactly once.",
      "If a Bachs confirmation is delayed, Billing \u201cCheck now\u201d and the return page verify the checkout directly with Bachs on the server and add the credits when payment is confirmed \u2014 still test mode (sandbox) until live payments are approved, so no real money moves yet.",
    ],
  },
  {
    date: "28 December 2026",
    title: "X credits update in real time",
    tag: "Improved",
    points: [
      "Your X credit balance on the Dashboard and in Billing now updates live — after a purchase, an adjustment from Postbeam support, or (once X posting launches) a post — with no hard refresh needed. It also refreshes the moment you return to the tab.",
      "After checkout, the confirmation page and Billing check live until Bachs confirms and your credits land, and say honestly while they are still confirming. Credits are only charged when an X post actually goes out (5 credits per post); X posting itself is still coming soon.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Cleaner platform cards on the landing page",
    tag: "Improved",
    points: [
      "Each platform card now has a smaller logo at the top-left with the views beside it, the video title on one straight line, and the write-up under it on one straight line. The platform name text is gone — the logo says it.",
    ],
  },
  {
    date: "28 December 2026",
    title: "What's new shrinks after 3 seconds",
    tag: "Improved",
    points: [
      "Like the Beam support button, the What's new card on the landing page now shrinks into a small pill after 3 seconds — top-left on phones, bottom-left on larger screens. Tap the pill to reopen it.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Admin can adjust X credits",
    tag: "Improved",
    points: [
      "In Admin, each member now shows account credits and X credits separately, and the owner can add or remove X posting credits for a member without changing their account credits.",
    ],
  },
  {
    date: "28 December 2026",
    title: "More space on Dashboard phones",
    tag: "Improved",
    points: [
      "On phones, there is now clear space between the + Create post / credits buttons and the Scheduled and Posted boxes below them. Larger screens are unchanged.",
    ],
  },
  {
    date: "28 December 2026",
    title: "Create post first on Dashboard phones",
    tag: "Improved",
    points: [
      "On phones, the Dashboard now puts + Create post before your credits button, with both buttons shifted up a little and centred. Larger screens are unchanged.",
    ],
  },
  {
    date: "27 December 2026",
    title: "What's new at the top-left on phones",
    tag: "Improved",
    points: [
      "On phones, the What's new card on the landing page now sits in the top-left corner. On larger screens it stays in the bottom-left.",
    ],
  },
  {
    date: "27 December 2026",
    title: "Credits moved in Billing",
    tag: "Improved",
    points: [
      "Your account credits and X credits — balance, credit packs and credit purchases — now sit together in Billing just before the invite-a-creator link box.",
    ],
  },
  {
    date: "27 December 2026",
    title: "Simpler credits button on Dashboard",
    tag: "Improved",
    points: [
      "Your credit balance is now a single button next to Create post. Tap it to open Billing and buy more credits.",
    ],
  },
  {
    date: "27 December 2026",
    title: "Compare plans now shows X credits",
    tag: "Improved",
    points: [
      "The Compare plans table in Billing now shows Pro's 150 free X credits, the extra credit packs (100 for $10, 200 for $20, 500 for $50, Pro only) and custom thumbnails on every plan, alongside platforms, features and limits.",
    ],
  },
  {
    date: "27 December 2026",
    title: "X credits for Pro",
    tag: "New",
    points: [
      "Your X credit balance now sits on the Dashboard next to Create post. One X post will use 5 credits.",
      "Pro includes 150 free X credits. Need more? Add 100 credits for $10, 200 for $20 or 500 for $50 in Billing — X credits are Pro only, and your credit purchases are listed there too.",
    ],
  },
  {
    date: "27 December 2026",
    title: "Changelog on the landing page",
    tag: "New",
    points: [
      "This changelog now floats on the landing page showing the latest updates, with the full history here and a Changelog link in the footer. Every update we ship will appear in both places.",
    ],
  },
  {
    date: "26 December 2026",
    title: "Ask Beam, logo shortcut & real Bachs balance",
    tag: "Improved",
    points: [
      "Beam now greets you as an Ask Beam pill at the bottom-right and shrinks to its circle after 4 seconds. Drag it anywhere — it resets to the bottom-right on your next visit.",
      "Tapping the Postbeam logo at the top-left of the app takes you straight to your Dashboard.",
      "Admin now reads the Bachs balance directly, with available, pending and reserve split, so it matches the Bachs dashboard. Monthly recurring revenue is labelled for what it is: the monthly value of active subscriptions, yearly plans divided by 12.",
    ],
  },
  {
    date: "26 December 2026",
    title: "Google verified Postbeam for YouTube",
    tag: "New",
    points: [
      "Google approved Postbeam's YouTube access, so connecting YouTube no longer shows an unverified-app warning and there is no 100-user cap.",
    ],
  },
  {
    date: "25 December 2026",
    title: "Instagram publishing & honest per-platform results",
    tag: "New",
    points: [
      "Post Now really publishes to Instagram for connected accounts, alongside YouTube.",
      "If one platform succeeds and another fails, the post now says Partially posted with a tick or cross per platform and the exact error — never a false Posted.",
      "YouTube thumbnails retry automatically and report the exact Google error if they still fail.",
    ],
  },
  {
    date: "24 December 2026",
    title: "Thumbnails, separate Facebook/Instagram & TikTok choices",
    tag: "New",
    points: [
      "Add one optional thumbnail in Create post or Bulk upload and it goes to every selected platform that accepts one; TikTok and Instagram limits are explained in the form.",
      "Facebook and Instagram now connect separately, with a Posting Page selector when you manage more than one Facebook Page.",
      "TikTok posts show your account, privacy choice, comment/duet/stitch toggles and commercial-content disclosure before posting, exactly as TikTok requires.",
    ],
  },
  {
    date: "23 December 2026",
    title: "Scheduled posts publish from the server",
    tag: "New",
    points: [
      "Scheduled videos now upload to Postbeam's server storage and publish at the set time even with the app closed, with per-platform results in Calendar.",
      "Posting with a platform ticked but not connected now pops up a clear warning with Connect or Uncheck, instead of failing silently.",
      "Referral rewards went live: a Creator friend earns you a free Starter month, a Pro friend a free Creator month.",
    ],
  },

  {
    date: "25 December 2026",
    title: "Plan names: Starter and Pro",
    tag: "Improved",
    points: [
      "Our plans are now Free, Starter, Creator and Pro. Starter was Basic and Pro was Professional — same prices, same features, only the names changed.",
    ],
  },
  {
    date: "23 December 2026",
    title: "Payments through Bachs (test mode)",
    tag: "New",
    points: [
      "Paid plans now check out through Bachs secure checkout — Starter $1 first month then $8, Creator $21, Pro $50, yearly 40% off. While Bachs account verification completes, checkout runs in sandbox test mode and no real money moves.",
      "Your plan activates from Bachs payment confirmation, billing history shows real invoices, and cancelling keeps your plan until the end of the paid period.",
      "Card numbers never touch Postbeam's servers.",
    ],
  },
  {
    date: "22 December 2026",
    title: "Production cleanup — real data only",
    tag: "Improved",
    points: [
      "Removed every example post, sample metric, sample member and simulated payment history. Dashboards, Analytics and Admin now show your real data or honest empty states.",
      "Member database is live, so Admin shows real members and revenue.",
      "No fake upgrades — plan changes only from real payment confirmation.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Sign in with Google",
    tag: "New",
    points: [
      "Continue with Google on the landing page now really signs you in — pick your Google account and you land on your dashboard. No Postbeam password, ever.",
      "Your name, email and Google photo show in the sidebar and Profile, with Sign out in both places. Sessions last 30 days.",
      "Apple sign-in is coming soon.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Uploads up to 2 GB",
    tag: "Improved",
    points: [
      "The per-video upload limit is now 2 GB on Create post, Bulk upload and the YouTube upload — up from the old 256 MB test limit.",
      "YouTube uploads now stream in 8 MB chunks through a resumable session, with real progress. If your connection drops, Postbeam asks YouTube where it stopped and resumes instead of starting the whole file over.",
      "Files over 2 GB are rejected with a clear message before anything uploads.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Live YouTube stats on Analytics",
    tag: "New",
    points: [
      "Once YouTube is connected, Analytics shows your real channel at the top: subscribers, total views, video count, recent likes, comments and engagement.",
      "See your best recent video and a table of your latest 10 uploads with views, likes and comments, plus a Refresh button for fresh numbers.",
      "Analytics shows real channel data only — no sample numbers.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Drag & drop video uploading",
    tag: "Improved",
    points: [
      "Drag a video straight onto Create post — the box lights up, and dropping onto an existing preview replaces it. Clicking to browse still works.",
      "Bulk upload accepts several dropped videos at once, and the YouTube upload on Accounts accepts drag & drop too.",
      "Non-video files are rejected with a clear message, and dropping a file outside the upload box no longer makes the browser open it and lose your form.",
    ],
  },
  {
    date: "20 December 2026",
    title: "YouTube connection & upload",
    tag: "New",
    points: [
      "Connect YouTube from Accounts with real Google OAuth — Postbeam never sees your Google password, and tokens stay server-side in an encrypted httpOnly cookie for the local preview.",
      "Connected channel title, handle, subscribers, videos and views appear on Accounts, and Beam's analytics adapter now reads real recent-video statistics through a server route.",
      "Upload one video directly to your channel with title, description, tags and privacy choice. Until Google audits Postbeam, YouTube may keep API uploads private.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Installable app & trust pages",
    tag: "New",
    points: [
      "Postbeam is now installable: add it to your home screen like a real app, with an offline page when there's no connection.",
      "Cookie consent banner — essential storage only, no tracking cookies.",
      "This changelog, plus a Security page explaining sign-in, tokens and permissions.",
      "Data export now includes your plan, caption templates and support tickets, not just profile and posts.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Referral rewards with fair rules",
    tag: "New",
    points: [
      "Invite a creator who subscribes to Creator and earn a Starter plan free for 1 month; a Pro friend earns you a Creator plan free for 1 month.",
      "Fair catches built in: once per friend on their first subscription only, renewals earn nothing, and one free reward month at a time — even if 10 friends join in the same month.",
      "Reward table and terms on Billing, in the Terms, Beam bot and Support FAQ.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Starter retention offer & cancel survey",
    tag: "New",
    points: [
      "Cancelling now asks why first — 10 reasons to choose from, so we learn what to fix.",
      "Starter monthly members who paid $1 then $8 and try to cancel are offered 40% off the next month ($8 → $4.80) to stay. Creator and Pro cancel normally, no discount games.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Upgrade pop-up for locked platforms",
    tag: "Improved",
    points: [
      "Clicking a platform your plan doesn't include now explains itself: which plan unlocks it, the price, and an Upgrade button — in calendar edit, Create post, bulk upload and profile defaults.",
      "X and Snapchat show their matching “Coming soon — included in Pro at launch” pop-up.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Calendar day panel",
    tag: "New",
    points: [
      "Click any calendar day to pop out that day's scheduled posts — edit title, caption, time and platforms, delete with confirmation, or add a new post to that day with the date prefilled.",
      "Drag-and-drop rescheduling and Beam's ★ recommended days kept.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Silent landing videos & bigger poster boxes",
    tag: "Improved",
    points: [
      "The six platform boxes on the landing page now play short silent video loops — audio removed from the files completely, small platform icon as a badge.",
      "Bigger, taller video boxes in a 3 × 2 grid; Coming soon badges kept on X and Snapchat.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Link-in-bio & one Save button",
    tag: "New",
    points: [
      "Social handles & link-in-bio: one public page (/u/yourname) with buttons to all your channels, ready to paste into every bio.",
      "Profile now has one sticky “Save changes” button at the top, beside your current plan — edit anything, press once.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Pro polish round",
    tag: "New",
    points: [
      "Privacy policy and Terms of service in plain English, Status page, landing FAQ and rich footer.",
      "Onboarding checklist, empty states, toast confirmations and keyboard shortcuts (C / D / P / ?).",
      "Bulk upload, drag-and-drop calendar, caption templates, first-comment field, team seats preview and weekly report preview.",
    ],
  },
  {
    date: "20 December 2026",
    title: "Postbeam is born",
    tag: "New",
    points: [
      "Landing page with “Beam your videos to every platform”, Google/Apple sign-in buttons (wiring next) and the red P as every new member's default picture.",
      "Dashboard, Create post with AI title & hashtag suggestions, best-time-to-post, Posts, Calendar, Analytics preview, Accounts, Billing & plans, Profile and Support with Beam, the chat assistant.",
      "Plans set: Free (YouTube), Starter $8 (YouTube + TikTok, first month $1), Creator $21 (4 video platforms), Pro $50 (pro features; X & Snapchat included at launch). Yearly billing saves 40%.",
    ],
  },
];
