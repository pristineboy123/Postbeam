/**
 * bot.ts — the brain of "Beam", the Postbeam chat assistant.
 *
 * Beam is RULE-BASED: it reads the member's message, looks
 * for keywords ("price", "tiktok", "password"…), and replies
 * with a prepared answer. No AI API, no internet, no cost —
 * it runs entirely in the browser and answers instantly.
 *
 * Later we can upgrade Beam to a real AI API (e.g. an LLM
 * that reads these same FAQs). When that happens, only this
 * file changes — the chat widget stays the same.
 *
 * IMPORTANT: every answer must be honest about what Postbeam
 * can do TODAY. Platform posting, real sign-in and payments
 * are still being connected, so Beam must never promise
 * live posting or charging.
 */

/** One chat message in the widget. */
export interface BotMessage {
  from: "beam" | "user";
  text: string;
  /**
   * Optional button shown under Beam's reply,
   * e.g. { label: "Open Support", href: "/support" }.
   */
  action?: { label: string; href: string };
}

/** Beam's first message when the chat opens. */
export const BOT_GREETING =
  "Hi, I'm Beam ⚡ your Postbeam assistant. Ask me about plans, connecting platforms, scheduling a post — or tap a topic below.";

/** Quick-reply chips shown under the greeting. */
export const BOT_QUICK_REPLIES = [
  "Pricing",
  "Connect YouTube",
  "Schedule a post",
  "Talk to support",
];

/**
 * The rules. Each rule has keywords to look for and the
 * answer to give. Rules are checked top to bottom, so put
 * specific topics before general ones.
 */
interface BotRule {
  keywords: string[];
  reply: string;
  action?: { label: string; href: string };
}

const RULES: BotRule[] = [
  // --- Talk to a human / support -------------------------------
  {
    keywords: ["talk to support", "human", "agent", "real person", "help me", "issue", "problem", "complaint"],
    reply:
      "I can connect you with support. Open the Support page, pick a category, describe the issue, and you'll get a ticket number (like PB-4832) so it can be tracked. Heads-up: the support inbox connection is the next step, so tickets are saved in your browser as a preview for now.",
    action: { label: "Open Support", href: "/support" },
  },
  // --- Cancel / refund -----------------------------------------
  {
    keywords: ["cancel", "refund", "money back", "unsubscribe"],
    reply:
      "You can cancel anytime — there's no lock-in. Right now payments aren't connected yet (Stripe is the next step), so no card has been charged and there's nothing to refund. Once payments are live, cancelling will stop the next renewal and you'll keep your plan until the end of the paid month. Cancelling first asks why (a quick reason survey). On Basic monthly, if you have already paid both the $1 first month and the $8 second month, you may then see a save offer — 40% off your next month ($8 → $4.80) — before the cancellation goes through; if the second month was not paid, or you are on Creator/Professional, there is no discount offer. If something's wrong, open a support ticket and we'll sort it out.",
    action: { label: "Open Support", href: "/support" },
  },
  // --- Referral / invite ---------------------------------------
  {
    keywords: ["referral", "refer", "invite", "invited", "free month"],
    reply:
      "Invite a creator with your referral link on the Billing page. When your friend subscribes to the Creator or Professional plan, you earn 1 month free — the plan one tier below theirs: Creator plan earns you a Basic plan free; Professional plan earns you a Creator plan free. Inviting a Basic subscriber earns no reward. You earn the free month once per friend, on their first subscription. Renewals don't earn another reward — invite more creators to earn more. One free month at a time: even if 10 friends subscribe in the same month, you earn one reward month. After it ends, a new friend's first subscription can earn you another. Extra invites during an active reward month don't bank or stack extra months. Already on a higher plan? The reward month extends your current plan. Honest status: referral tracking and rewards activate when real accounts + payments connect — the reward will apply as a free month/coupon, and the count is a preview (0) until then.",
    action: { label: "Get my referral link", href: "/billing" },
  },
  // --- Pricing / plans -----------------------------------------
  {
    keywords: ["price", "pricing", "plan", "cost", "how much", "basic", "creator", "professional", "free plan", "upgrade", "subscription", "dollar"],
    reply:
      "Postbeam has 4 plans, monthly or yearly (yearly saves 40%):\n• Free — $0/month, YouTube only, 10 scheduled posts/month.\n• Basic — $8/month (first-timers pay $1 for the first month) or $57.60/year ($4.80/month). YouTube + TikTok, 100 posts/month.\n• Creator — $21/month or $151.20/year ($12.60/month). All 4 video platforms (YouTube, TikTok, Instagram, Facebook), unlimited posts.\n• Professional — $50/month or $360/year ($30/month). The 4 video platforms plus team seats and advanced analytics; X and LinkedIn are coming soon and will be included in Professional at launch.\nPayments aren't connected yet (Stripe is next), so upgrading is a preview for now — no card is charged.",
    action: { label: "See plans", href: "/billing" },
  },
  // --- Billing / payment ---------------------------------------
  {
    keywords: ["billing", "pay", "payment", "card", "stripe", "charge", "invoice"],
    reply:
      "Billing lives on the Billing & plans page. Honest status: payments are not connected yet — Stripe is the next step. The checkout you see is a labelled preview: card fields are disabled, no card is charged, and card numbers are never collected or stored.",
    action: { label: "Billing & plans", href: "/billing" },
  },
  // --- Connect YouTube -----------------------------------------
  {
    keywords: ["youtube"],
    reply:
      "YouTube is the first real connection. On the Accounts page, click Connect YouTube, choose the Google account that owns your channel, and approve access — Postbeam never sees your Google password. Once connected, Beam can read your channel statistics and you can test-upload a video. Until Google audits Postbeam, YouTube may keep API uploads private even if you choose Public. YouTube is included in every plan, even Free.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  // --- Connect TikTok ------------------------------------------
  {
    keywords: ["tiktok"],
    reply:
      "TikTok needs a TikTok developer app plus a Content Posting API audit before posts can go public automatically — that approval is part of Phase 2, after YouTube and Meta. Until then TikTok shows \"Not connected\". TikTok posting is included in the Basic ($1 first month, then $8/month, or $57.60/year), Creator ($21/month or $151.20/year) and Professional ($50/month or $360/year) plans. Yearly billing saves 40%.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  // --- Connect Instagram ---------------------------------------
  {
    keywords: ["instagram", "reels", "reel"],
    reply:
      "Instagram connects through one Meta developer app (the same app as Facebook) and needs app review for publishing permissions, plus a professional Instagram account. One honest limit: some Instagram accounts cannot schedule through the API, only post immediately — Postbeam would hold your video and post it at the scheduled time. Instagram is included in the Creator ($21/month or $151.20/year) and Professional ($50/month or $360/year) plans. Yearly billing saves 40%. Connection is Phase 2, after YouTube.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  // --- Connect Facebook ----------------------------------------
  {
    keywords: ["facebook", "meta"],
    reply:
      "Facebook connects through one Meta developer app (the same app as Instagram) and needs app review for publishing permissions, plus a Facebook Page you manage. That's Phase 2, after YouTube. Facebook is included in the Creator ($21/month or $151.20/year) and Professional ($50/month or $360/year) plans. Yearly billing saves 40%. Until approval lands, it shows \"Not connected\".",
    action: { label: "Accounts page", href: "/accounts" },
  },
  // --- Connect X (formerly Twitter) -----------------------------
  {
    keywords: ["twitter", "tweet", "x account", "post on x", "connect x"],
    reply:
      "X (formerly Twitter) is coming soon. We paused it while we work out API costs — X charges per post (more for posts with links), and we want pricing to stay fair before switching it on. When X launches it will be included in the Professional plan ($50/month or $360/year). The connection code is already installed, so it can switch on without a rebuild.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  // --- Connect LinkedIn -----------------------------------------
  {
    keywords: ["linkedin"],
    reply:
      "LinkedIn is coming soon. It needs a LinkedIn developer app and approval for posting permissions before Postbeam may post to your profile or a Company Page you manage. When LinkedIn launches it will be included in the Professional plan ($50/month or $360/year). The connection code is already installed — and Beam already knows LinkedIn's best times are Tue–Thu business hours.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  // --- Connect accounts (general) ------------------------------
  {
    keywords: ["connect", "not connected", "link account", "api", "approval", "phase 2"],
    reply:
      "YouTube can connect now from the Accounts page with Google OAuth. TikTok, Instagram and Facebook still show \"Not connected\" because each needs its developer app + approval first. The order is: 1) YouTube, 2) Facebook + Instagram through one Meta app, 3) TikTok (needs an audit). X and LinkedIn are coming soon — X is paused while we work out its per-post API costs so pricing stays fair, and both will be included in Professional at launch.",
    action: { label: "Accounts page", href: "/accounts" },
  },
  // --- Video not posting (troubleshooting) ---------------------
  {
    keywords: ["not posting", "didn't post", "didnt post", "did not post", "not post", "didn't go out", "not go out", "failed", "stuck", "not working", "error"],
    reply:
      "Sorry about that. Quick checks: 1) Is the platform connected on the Accounts page? YouTube connects with Google OAuth; TikTok, Instagram and Facebook are still Phase 2, so scheduled posts for them save in Postbeam as a preview. 2) Is the platform included in your plan? (Free = YouTube only.) 3) Check the Calendar/Posts page for the post's status and time. For a YouTube test upload, also check whether Google kept it private until Postbeam is audited. If it's still wrong, open a support ticket with the post title and what happened.",
    action: { label: "Open Support", href: "/support" },
  },
  // --- Scheduling / posting ------------------------------------
  {
    keywords: ["schedule", "post", "upload", "publish", "create", "video"],
    reply:
      "To schedule a post: go to Create post, upload your video (you'll see a preview), write a title and caption, tick the platforms, then choose Post now, Schedule (pick a date + time), or Save as draft. Scheduled posts appear on your Calendar. Honest note: YouTube can connect and test-upload from Accounts now, while automatic scheduled publishing and the other platforms are still being wired up, so queued posts are saved in Postbeam as a preview for now.",
    action: { label: "Create a post", href: "/create" },
  },
  // --- Sign-in / password --------------------------------------
  {
    keywords: ["sign in", "login", "log in", "password", "google", "apple", "account access", "forgot"],
    reply:
      "Postbeam has no passwords at all — sign-in is with your Google account or your Apple account, so there's no password to forget or change. The sign-in buttons are being wired up next (Google first; Apple needs an Apple Developer account). Until then, use \"Preview the dashboard\" on the landing page to enter the app.",
  },
  // --- Profile picture / name ----------------------------------
  {
    keywords: ["profile", "picture", "photo", "avatar", "name", "username"],
    reply:
      "Click your picture or name at the bottom of the sidebar to open your Profile. There you can change your profile picture (every new member starts with the red Postbeam P), name, username, email, bio and timezone. Changes save in your browser and update the sidebar immediately.",
    action: { label: "Your profile", href: "/profile" },
  },
  // --- Theme ----------------------------------------------------
  {
    keywords: ["dark", "light", "theme", "mode"],
    reply:
      "Use the sun/moon toggle — top-right of the landing page, or next to your profile in the sidebar. Postbeam remembers your choice, and dark mode is the brand default to match the logo.",
  },
  // --- Hello ----------------------------------------------------
  {
    keywords: ["hello", "hi", "hey", "good morning", "good afternoon", "good evening"],
    reply:
      "Hello! 👋 I'm Beam. I can help with plans and pricing, connecting YouTube/TikTok/Instagram/Facebook (X and LinkedIn coming soon), scheduling posts, or reaching support. What do you need?",
  },
  // --- Thanks ---------------------------------------------------
  {
    keywords: ["thank", "thanks", "great", "awesome", "nice"],
    reply:
      "You're welcome! ⚡ Anything else — plans, platforms, scheduling? If you hit a real issue, the Support page is one tap away.",
    action: { label: "Open Support", href: "/support" },
  },
];

/**
 * Beam's answer to one message.
 * Lowercases the text, then returns the first matching rule.
 * If nothing matches, apologise and offer a support ticket.
 */
export function botReply(input: string): BotMessage {
  const text = input.toLowerCase();
  // Short keywords like "hi" must match a whole word,
  // otherwise "hi" would also match inside "this".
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
