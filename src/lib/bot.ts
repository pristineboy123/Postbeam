
export interface BotMessage {
  from: "beam" | "user";
  text: string;
  action?: { label: string; href: string };
}

export const BOT_GREETING =
  "Hi, I'm Beam ⚡ your Postbeam assistant. Ask me about plans, connecting platforms, scheduling a post — or tap a topic below.";

export const BOT_QUICK_REPLIES = [
  "Pricing",
  "Connect YouTube",
  "Schedule a post",
  "Talk to support",
];

interface BotRule {
  keywords: string[];
  reply: string;
  action?: { label: string; href: string };
}

const RULES: BotRule[] = [
  {
    keywords: ["talk to support", "human", "agent", "real person", "help me", "issue", "problem", "complaint"],
    reply:
      "I can connect you with support. Open the Support page, pick a category, describe the issue, and you'll get a ticket number (like PB-4832) so it can be tracked. Your ticket goes straight to Postbeam Support and replies appear under My tickets on the Support page.",
    action: { label: "Open Support", href: "/support" },
  },
  {
    keywords: ["cancel", "refund", "money back", "unsubscribe"],
    reply:
      "You can cancel anytime — there's no lock-in. Cancelling stops the next renewal and you'll keep your plan until the end of the paid month. Cancelling first asks why (a quick reason survey). On Starter monthly, if you have already paid both the $1 first month and the $8 second month, you may then see a save offer — 40% off your next month ($8 → $4.80) — before the cancellation goes through; if the second month was not paid, or you are on Creator/Pro, there is no discount offer. If something's wrong, open a support ticket and we'll sort it out.",
    action: { label: "Open Support", href: "/support" },
  },
  {
    keywords: ["referral", "refer", "invite", "invited", "free month"],
    reply:
      "Invite a creator with your referral link on the Referrals page. When your friend subscribes to the Creator or Pro plan, you earn 1 month free — the plan one tier below theirs: Creator plan earns you a Starter plan free; Pro plan earns you a Creator plan free. Inviting a Starter subscriber earns no reward. You earn the free month once per friend, on their first subscription. Renewals don't earn another reward — invite more creators to earn more. One free month at a time: even if 10 friends subscribe in the same month, you earn one reward month. After it ends, a new friend's first subscription can earn you another. Extra invites during an active reward month don't bank or stack extra months. Already on a higher plan? The reward month extends your current plan. Track invites and earnings on the Referrals page.",
    action: { label: "Get my referral link", href: "/referrals" },
  },
  {
    keywords: ["price", "pricing", "plan", "cost", "how much", "basic", "starter", "creator", "professional", "pro", "free plan", "upgrade", "subscription", "dollar"],
    reply:
      "Postbeam has 4 plans, monthly or yearly (yearly saves 40%):\n• Free — $0/month, YouTube only, 10 scheduled posts/month.\n• Starter — $8/month (first-timers pay $1 for the first month) or $57.60/year ($4.80/month). YouTube + TikTok, 100 posts/month.\n• Creator — $21/month or $151.20/year ($12.60/month). All 4 video platforms (YouTube, TikTok, Instagram, Facebook), unlimited posts.\n• Pro — $50/month or $360/year ($30/month). The 4 video platforms plus team seats and advanced analytics; LinkedIn personal-profile posting is included in Pro; X is coming soon and will be included in Pro at launch, and X posting uses credits (5 per post), Pro includes 150 free X credits every 30 days, and extra packs are 100/$10, 200/$20, 500/$50 in Billing.\nCheckout runs through Bachs secure checkout; while account verification completes it is in test mode, so no real money moves yet.",
    action: { label: "See plans", href: "/billing" },
  },
  {
    keywords: ["billing", "pay", "payment", "card", "bachs", "charge", "invoice"],
    reply:
      "Billing lives on the Billing & plans page. Checkout runs through Bachs secure checkout — card numbers are never collected or stored by Postbeam. While Bachs account verification completes, checkout is in sandbox test mode and no real money moves.",
    action: { label: "Billing & plans", href: "/billing" },
  },
  {
    keywords: ["disconnect", "authorization token", "token deleted", "7 days", "seven days", "delete my data", "remove access"],
    reply:
      "When you connect a platform, it gives Postbeam an authorization token — a digital key (not your password) that lets Postbeam publish and read analytics for you. If you disconnect YouTube in Postbeam, that token and the stored connection are deleted immediately, so Postbeam can no longer publish to that channel. YouTube's rules allow a maximum of 7 days for deleting stored YouTube data and tokens after disconnection or a deletion request — our Privacy Policy states that deadline, and disconnecting in the app is faster. Videos already published on YouTube stay on your channel, and your Postbeam drafts stay in your account.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["reconnect", "connect again", "every day", "every time i post", "connect youtube again"],
    reply:
      "No — you connect YouTube once and it stays connected. Post today, come back tomorrow or next week, and post again without reconnecting. Google's access key expires about every hour behind the scenes, but Postbeam renews it automatically. You would only reconnect if you disconnect YouTube, remove Postbeam's access in your Google settings, or Google cancels the key for security reasons.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["inactive", "away", "two weeks", "2 weeks", "still post", "keep posting", "not open", "offline", "holiday", "vacation"],
    reply:
      "Yes — scheduled videos keep posting while you're away. Your connection stays saved, scheduled videos are stored on Postbeam's server (not your phone or browser), and Postbeam publishes each one at its scheduled time even if you don't open the app for two weeks. The exceptions: disconnecting the platform, removing Postbeam's access in the platform's settings, the platform cancelling the connection for security reasons, or hitting the platform's daily upload limit.",
    action: { label: "See your Calendar", href: "/calendar" },
  },
  {
    keywords: ["youtube"],
    reply:
      "YouTube is the first real connection. On the Accounts page, click Connect YouTube, choose the Google account that owns your channel, and approve access — Postbeam never sees your Google password. Once connected, Accounts shows your channel and statistics, and you post from Create post — YouTube description, tags, Shorts/Long-form and privacy are set there. Accounts is only for connecting. Until Google audits Postbeam, YouTube may keep API uploads private even if you choose Public. YouTube is included in every plan, even Free.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["tiktok"],
    reply:
      "TikTok connects on the Accounts page through TikTok Login Kit. Until TikTok audits Postbeam, only app admins/testers can connect and API posts may stay private. TikTok posting is included in the Starter ($1 first month, then $8/month, or $57.60/year), Creator ($21/month or $151.20/year) and Pro ($50/month or $360/year) plans. Yearly billing saves 40%.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["instagram", "reels", "reel"],
    reply:
      "Instagram connects through Meta on the Accounts page — one Facebook login links your Page and Instagram professional account. Until Meta App Review approves publishing, only app admins/testers can connect. Instagram is included in the Creator ($21/month or $151.20/year) and Pro ($50/month or $360/year) plans. Yearly billing saves 40%.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["facebook profile", "facebook page", "manual share", "no page", "facebook", "meta"],
    reply:
      "Facebook has two paths in Postbeam. With a Facebook Page, Postbeam posts to the Page automatically. Without a Page, Postbeam prepares a manual share for your personal profile — video, caption, Share/Download/Copy buttons — because Meta removed the permission that let apps auto-post to personal profiles in 2018. It is never marked posted until you share it and tap Mark shared; scheduled profile posts become ready to share at their time. Create a Page and reconnect in Accounts to switch to automatic. Facebook is included in Creator and Pro. Until Meta App Review approves publishing, only app admins/testers can connect.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["twitter", "tweet", "x account", "post on x", "connect x"],
    reply:
      "X (formerly Twitter) is coming soon and is not connected yet — it needs an X developer app and prepaid API credits first. When X launches it will be included in the Pro plan ($50/month or $360/year) and posting will use credits: 5 credits per post, charged only when a post actually goes out, with 150 free credits every 30 days and extra packs in Billing. Your credit balance updates live on the Dashboard and in Billing.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["linkedin"],
    reply:
      "LinkedIn personal-profile posting is included in Pro ($50/month or $360/year). Connect your own profile in Accounts — posts go to your profile, not a Company Page (Company Page posting needs separate LinkedIn approval). If the LinkedIn card says a setup step is left, the developer app keys are not added on the server yet. LinkedIn access lasts about 60 days, then you reconnect in Accounts.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["connect", "not connected", "link account", "api", "approval", "phase 2"],
    reply:
      "YouTube can connect now from the Accounts page with Google OAuth. TikTok, Instagram and Facebook still show \"Not connected\" because each needs its developer app + approval first. The order is: 1) YouTube, 2) Facebook + Instagram through one Meta app, 3) TikTok (needs an audit). LinkedIn (Pro) connects in Accounts for personal-profile posting; X is coming soon — paused while we work out its per-post API costs so pricing stays fair — and will be included in Pro at launch.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  {
    keywords: ["not posting", "didn't post", "didnt post", "did not post", "not post", "didn't go out", "not go out", "failed", "stuck", "not working", "error"],
    reply:
      "Sorry about that. Quick checks: 1) Is the platform connected on the Accounts page? YouTube, Facebook + Instagram and TikTok connect on Accounts; automatic publishing still waits on platform approvals, so scheduled posts save in Postbeam until then. 2) Is the platform included in your plan? (Free = YouTube only.) 3) Check the Calendar/Posts page for the post's status and time. For a YouTube upload, also check its privacy status on YouTube. If it's still wrong, open a support ticket with the post title and what happened.",
    action: { label: "Open Support", href: "/support" },
  },
  {
    keywords: ["schedule", "post", "upload", "publish", "create", "video"],
    reply:
      "To schedule a post: go to Create post, upload your video (you'll see a preview), write a title and caption, tick the platforms, then choose Post now, Schedule (pick a date + time), or Save as draft. Scheduled posts appear on your Calendar. Honest note: YouTube, TikTok and Facebook publish once connected; automatic scheduled publishing switches on with cloud storage, so scheduled posts are saved in Postbeam until then.",
    action: { label: "Create a post", href: "/create" },
  },
  {
    keywords: ["sign in", "login", "log in", "password", "google", "apple", "account access", "forgot"],
    reply:
      "Postbeam has no passwords at all — sign-in is with your Google account or your Apple account, so there's no password to forget or change. The sign-in buttons are being wired up next (Google first; Apple needs an Apple Developer account). Until then, use \"Preview the dashboard\" on the landing page to enter the app.",
  },
  {
    keywords: ["profile", "picture", "photo", "avatar", "name", "username"],
    reply:
      "Click your picture or name at the bottom of the sidebar to open your Profile. There you can change your profile picture (every new member starts with the red Postbeam P), name, username, email, bio and timezone. Changes save in your browser and update the sidebar immediately.",
    action: { label: "Your profile", href: "/profile" },
  },
  {
    keywords: ["dark", "light", "theme", "mode"],
    reply:
      "Use the sun/moon toggle — top-right of the landing page, or next to your profile in the sidebar. Postbeam remembers your choice, and dark mode is the brand default to match the logo.",
  },
  {
    keywords: ["hello", "hi", "hey", "good morning", "good afternoon", "good evening"],
    reply:
      "Hello! 👋 I'm Beam. I can help with plans and pricing, connecting YouTube/TikTok/Instagram/Facebook/LinkedIn (X coming soon), scheduling posts, or reaching support. What do you need?",
  },
  {
    keywords: ["thank", "thanks", "great", "awesome", "nice"],
    reply:
      "You're welcome! ⚡ Anything else — plans, platforms, scheduling? If you hit a real issue, the Support page is one tap away.",
    action: { label: "Open Support", href: "/support" },
  },
];

export function botReply(input: string): BotMessage {
  const text = input.toLowerCase();
  const matches = (keyword: string) =>
    keyword.length <= 3
      ? new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text)
      : text.includes(keyword);
  for (const rule of RULES) {
    if (rule.keywords.some(matches)) {
      return { from: "beam", text: rule.reply, action: rule.action };
    }
  }
  return {
    from: "beam",
    text: "Sorry, I don't know that one yet — I'm a simple assistant for now. Try asking about pricing, connecting a platform, or scheduling a post. Or open a support ticket and a human will help you resolve it.",
    action: { label: "Open a support ticket", href: "/support" },
  };
}
