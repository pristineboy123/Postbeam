/**
 * plan.ts — Postbeam subscription plans.
 *
 * Pristine's pricing (no slashed/list prices):
 *   Monthly:  Free $0 · Basic $8/mo · Creator $21/mo ·
 *             Professional $50/mo.
 *             Basic first-timers pay $1 for the first month
 *             (monthly billing only), then $8/month.
 *   Yearly:   40% discount — pay 60% of (monthly x 12),
 *             billed once a year.
 *             Basic $57.60/year ($4.80/mo equivalent),
 *             Creator $151.20/year ($12.60/mo),
 *             Professional $360/year ($30/mo).
 *
 *   Free         → YouTube only
 *   Basic        → YouTube + TikTok
 *   Creator      → all 4 video platforms (YouTube, TikTok,
 *                  Instagram, Facebook)
 *   Professional → the same 4 video platforms + pro features.
 *                  X + LinkedIn are COMING SOON (paused — X API
 *                  charges per post) and will be included in
 *                  Professional at launch; they are NOT counted
 *                  as included yet.
 *
 * For now the chosen plan + billing period are remembered in
 * localStorage so the UI can react. When Stripe payments are
 * connected, the real plan will come from the server/database
 * instead — only this file changes.
 */

import type { PlatformId } from "./types";

export type PlanId = "free" | "basic" | "creator" | "professional";

/** How often a paid plan is billed. */
export type BillingPeriod = "monthly" | "yearly";

/** Yearly billing discount: 40% off (pay 60% of monthly x 12). */
export const YEARLY_DISCOUNT = 0.4;

/**
 * Basic-only retention ("save") offer — Pristine's rule:
 * a Basic monthly member who paid $1 (first month) then $8
 * (second month) and tries to cancel before the third month is
 * offered 40% off that next month ($8 -> $4.80), then back to
 * $8/month. Creator and Professional get NO retention discount.
 * When Stripe connects, this becomes a one-invoice coupon.
 */
export const BASIC_RETENTION_DISCOUNT = 0.4;

export interface RetentionOffer {
  plan: "basic";
  discountPercent: 40;
  appliesToNextInvoice: true;
  acceptedAt: string;
}

/** Next-month price with the Basic retention offer: $8 -> $4.80. */
export function retentionNextMonthPrice(plan: PlanInfo): number {
  return roundMoney(plan.pricePerMonth * (1 - BASIC_RETENTION_DISCOUNT));
}

export interface PlanInfo {
  id: PlanId;
  name: string;
  /** Monthly price in US dollars. Yearly is derived (40% off). */
  pricePerMonth: number;
  /** Special first-month price for new members (monthly billing only). */
  firstMonthPrice?: number;
  tagline: string;
  /** Platforms this plan can post to. */
  platforms: PlatformId[];
  /**
   * Display-only platforms included when they launch (Professional:
   * X + LinkedIn). Shown with a "Coming soon" badge on the plan
   * card, but NOT postable/selectable yet — planIncludes() and
   * planNeededFor() deliberately ignore this list, so gating is
   * unchanged until launch.
   */
  comingSoonPlatforms?: PlatformId[];
  features: string[];
  /** Highlight badge on the pricing card, e.g. "Most popular". */
  badge?: string;
}

/** The single list of plans used everywhere (billing, sidebar…). */
export const PLANS: PlanInfo[] = [
  {
    id: "free",
    name: "Free",
    pricePerMonth: 0,
    tagline: "Start beaming to YouTube",
    platforms: ["youtube"],
    features: [
      "YouTube posting",
      "10 scheduled posts / month",
      "1 connected account",
      "Calendar & drafts",
    ],
  },
  {
    id: "basic",
    name: "Basic",
    pricePerMonth: 8,
    firstMonthPrice: 1,
    tagline: "YouTube + TikTok, the two Shorts engines",
    platforms: ["youtube", "tiktok"],
    features: [
      "YouTube + TikTok posting",
      "100 scheduled posts / month",
      "2 connected accounts",
      "Calendar, drafts & queue",
      "Cancel anytime",
    ],
  },
  {
    id: "creator",
    name: "Creator",
    pricePerMonth: 21,
    tagline: "All 4 video platforms",
    platforms: ["youtube", "tiktok", "instagram", "facebook"],
    badge: "Most popular",
    features: [
      "All 4 video platforms: YouTube, TikTok, Instagram, Facebook",
      "Unlimited scheduled posts",
      "Unlimited connected accounts",
      "Calendar, drafts & queue",
      "Analytics (coming soon)",
      "Priority support",
      "Cancel anytime",
    ],
  },
  {
    id: "professional",
    name: "Professional",
    pricePerMonth: 50,
    tagline: "4 video platforms + pro features",
    platforms: ["youtube", "tiktok", "instagram", "facebook"],
    // Shown on the card with a Coming soon badge; included at launch.
    comingSoonPlatforms: ["x", "linkedin"],
    badge: "For pros & teams",
    features: [
      "All 4 video platforms: YouTube, TikTok, Instagram, Facebook",
      "X & LinkedIn included when they launch (coming soon)",
      "Unlimited scheduled posts",
      "Unlimited connected accounts",
      "Team seats (coming soon)",
      "Advanced analytics (coming soon)",
      "Priority support",
      "Cancel anytime",
    ],
  },
];

/**
 * Referral rewards — Pristine's rule: when an invited member
 * makes their FIRST paid subscription, the inviter earns 1
 * month free of
 * the plan one tier below the friend's plan. Only Creator and
 * Professional subscriptions earn a reward — inviting a Basic
 * subscriber earns nothing:
 *   friend subscribes Creator plan      -> inviter gets
 *                                          Basic plan free, 1 month
 *   friend subscribes Professional plan -> inviter gets
 *                                          Creator plan free, 1 month
 * Earned ONLY ONCE per invited member: if that member renews
 * or continues paying (e.g. Professional again next month), the
 * inviter does NOT earn another free month from that same
 * member. Each new invited member can earn one reward.
 * CAP — one active reward month at a time across ALL tiers:
 * even if 10 invited members subscribe Professional in the
 * same month, the inviter gets only ONE free Creator month.
 * Extra invites during an active reward month do NOT bank or
 * stack extra months. After that free month ends, bringing
 * another new subscriber earns another reward month.
 * If the inviter is already on a higher plan, that one reward
 * month extends their current plan by a month (applied as
 * a free month / coupon once payments connect). Preview only
 * until accounts + payments are live.
 */
export const REFERRAL_REWARDS: { friendPlan: PlanId; rewardPlan: PlanId }[] = [
  { friendPlan: "creator", rewardPlan: "basic" },
  { friendPlan: "professional", rewardPlan: "creator" },
];

/** Reward plan the inviter earns when a friend subscribes. */
export function referralRewardFor(friendPlan: PlanId): PlanInfo | null {
  const row = REFERRAL_REWARDS.find((r) => r.friendPlan === friendPlan);
  return row ? planInfo(row.rewardPlan) : null;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Yearly price: 60% of (monthly x 12). Basic $57.60, Creator $151.20, Professional $360. */
export function yearlyPrice(plan: PlanInfo): number {
  return roundMoney(plan.pricePerMonth * 12 * (1 - YEARLY_DISCOUNT));
}

/** Yearly price expressed per month. Basic $4.80, Creator $12.60, Professional $30. */
export function yearlyMonthlyEquivalent(plan: PlanInfo): number {
  return roundMoney(yearlyPrice(plan) / 12);
}

/** Money saved per year vs paying monthly. */
export function yearlySavings(plan: PlanInfo): number {
  return roundMoney(plan.pricePerMonth * 12 - yearlyPrice(plan));
}

/** Price charged for one billing period (before any first-month offer). */
export function periodPrice(plan: PlanInfo, period: BillingPeriod): number {
  return period === "yearly" ? yearlyPrice(plan) : plan.pricePerMonth;
}

/** "$8", "$57.60" — whole dollars without decimals, cents when needed. */
export function formatMoney(n: number): string {
  return `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

/** Helper: look up a plan by id. */
export function planInfo(id: PlanId): PlanInfo {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}

/** Cheapest plan that unlocks a platform (for lock tags). */
export function planNeededFor(platform: PlatformId): PlanInfo {
  return PLANS.find((p) => p.platforms.includes(platform)) ?? PLANS[0];
}

/** Is this platform included in this plan? */
export function planIncludes(plan: PlanId, platform: PlatformId): boolean {
  return planInfo(plan).platforms.includes(platform);
}

const STORAGE_KEY = "postbeam-plan-v1";
/** Event fired when the plan changes, so open pages re-render. */
export const PLAN_CHANGED_EVENT = "postbeam-plan-changed";

export interface CancelReasonRecord {
  reason: string;
  detail?: string;
  plan: PlanId;
  at: string;
}

interface StoredPlan {
  plan: PlanId;
  period: BillingPeriod;
  /** Accepted Basic retention offer, if any. */
  retentionOffer?: RetentionOffer | null;
  /**
   * Successful payments on the current subscription (preview
   * model; Stripe invoice history replaces this later).
   * Basic monthly: 1 = paid $1 first month only,
   * 2 = also paid $8 second month (retention-eligible).
   */
  paymentsCount?: number;
  subscribedAt?: string;
  /** Last cancel-survey answer (preview analytics). */
  lastCancelReason?: CancelReasonRecord | null;
}

function loadStored(): StoredPlan {
  const fallback: StoredPlan = { plan: "free", period: "monthly" };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    // Older versions stored just the plan id as a plain string.
    if (
      raw === "basic" ||
      raw === "creator" ||
      raw === "professional" ||
      raw === "free"
    ) {
      return { plan: raw, period: "monthly" };
    }
    const parsed = JSON.parse(raw) as Partial<StoredPlan>;
    const plan =
      parsed.plan === "basic" ||
      parsed.plan === "creator" ||
      parsed.plan === "professional"
        ? parsed.plan
        : "free";
    const period = parsed.period === "yearly" ? "yearly" : "monthly";
    // Retention offer only ever valid on Basic monthly.
    const offer = parsed.retentionOffer;
    const retentionOffer: RetentionOffer | null =
      plan === "basic" &&
      period === "monthly" &&
      offer?.plan === "basic" &&
      offer.discountPercent === 40 &&
      offer.appliesToNextInvoice === true &&
      typeof offer.acceptedAt === "string"
        ? offer
        : null;
    // Preview seed: an existing Basic monthly member with no
    // recorded payment history defaults to 2 payments (paid $1 +
    // $8) so the retention offer can be seen/tested. The Billing
    // page simulate toggle can set it back to 1.
    const paymentsCount =
      typeof parsed.paymentsCount === "number" && parsed.paymentsCount >= 0
        ? Math.floor(parsed.paymentsCount)
        : plan === "basic" && period === "monthly"
          ? 2
          : plan === "free"
            ? 0
            : 1;
    return {
      plan,
      period,
      retentionOffer,
      paymentsCount,
      subscribedAt:
        typeof parsed.subscribedAt === "string" ? parsed.subscribedAt : undefined,
      lastCancelReason: parsed.lastCancelReason ?? null,
    };
  } catch {
    return fallback;
  }
}

/** Load the current plan. New members start on Free. */
export function loadPlan(): PlanId {
  return loadStored().plan;
}

/** Load the billing period chosen with the current plan. */
export function loadBillingPeriod(): BillingPeriod {
  return loadStored().period;
}

/** Load the accepted Basic retention offer, if any. */
export function loadRetentionOffer(): RetentionOffer | null {
  return loadStored().retentionOffer ?? null;
}

/** Successful payments on the current subscription (preview). */
export function loadPaymentsCount(): number {
  return loadStored().paymentsCount ?? 0;
}

/** Last cancel-survey answer, if any (admin panel reads this). */
export function loadLastCancelReason(): CancelReasonRecord | null {
  return loadStored().lastCancelReason ?? null;
}

/**
 * The full stored plan state, for the data export on Profile.
 * Contains no secrets — plan, period and preview bookkeeping.
 */
export function loadPlanState(): {
  plan: PlanId;
  period: BillingPeriod;
  paymentsCount: number;
  subscribedAt?: string;
  retentionOffer: RetentionOffer | null;
  lastCancelReason: CancelReasonRecord | null;
} {
  const stored = loadStored();
  return {
    plan: stored.plan,
    period: stored.period,
    paymentsCount: stored.paymentsCount ?? 0,
    subscribedAt: stored.subscribedAt,
    retentionOffer: stored.retentionOffer ?? null,
    lastCancelReason: stored.lastCancelReason ?? null,
  };
}

/**
 * Retention eligibility (Pristine's rule): Basic monthly AND at
 * least 2 successful payments — month 1 ($1) and month 2 ($8)
 * both paid — and the offer not already accepted. If the second
 * $8 was never paid, NO offer pops up.
 */
export function isRetentionEligible(): boolean {
  const stored = loadStored();
  return (
    stored.plan === "basic" &&
    stored.period === "monthly" &&
    (stored.paymentsCount ?? 0) >= 2 &&
    !stored.retentionOffer
  );
}

/**
 * Preview-only simulation of payment history so both cases can
 * be tested before Stripe exists. Real eligibility will read
 * Stripe invoice history instead.
 */
export function setSimulatedPaymentsCount(count: number): void {
  if (typeof window === "undefined") return;
  const stored = loadStored();
  writeStored({ ...stored, paymentsCount: Math.max(0, Math.floor(count)) });
}

/** Store the cancel-survey answer (preview analytics). */
export function recordCancelReason(
  reason: string,
  detail?: string,
): void {
  if (typeof window === "undefined") return;
  const stored = loadStored();
  writeStored({
    ...stored,
    lastCancelReason: {
      reason,
      detail: detail?.trim() ? detail.trim() : undefined,
      plan: stored.plan,
      at: new Date().toISOString(),
    },
  });
}

function writeStored(stored: StoredPlan): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  window.dispatchEvent(new Event(PLAN_CHANGED_EVENT));
}

/**
 * Save plan + billing period and tell every open page.
 * Changing plan/period clears any retention offer (it was tied
 * to the Basic monthly subscription it was offered on).
 */
export function savePlan(plan: PlanId, period: BillingPeriod = "monthly"): void {
  if (typeof window === "undefined") return;
  const prev = loadStored();
  const sameSubscription = prev.plan === plan && prev.period === period;
  writeStored({
    plan,
    period: plan === "free" ? "monthly" : period,
    retentionOffer: null,
    // A brand-new paid subscription starts at 1 payment (today's
    // checkout: Basic monthly = the $1 first month). Keeping the
    // same plan/period keeps its payment history.
    paymentsCount: plan === "free" ? 0 : sameSubscription ? prev.paymentsCount : 1,
    subscribedAt:
      plan === "free"
        ? undefined
        : sameSubscription
          ? prev.subscribedAt
          : new Date().toISOString(),
    lastCancelReason: prev.lastCancelReason ?? null,
  });
}

/**
 * Accept the Basic retention offer: stay on Basic monthly with
 * 40% off the next invoice ($8 -> $4.80), then $8/month again.
 * Preview only until Stripe applies it as a one-invoice coupon.
 */
export function acceptBasicRetentionOffer(): RetentionOffer {
  const offer: RetentionOffer = {
    plan: "basic",
    discountPercent: 40,
    appliesToNextInvoice: true,
    acceptedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    const prev = loadStored();
    writeStored({
      ...prev,
      plan: "basic",
      period: "monthly",
      retentionOffer: offer,
    });
  }
  return offer;
}
