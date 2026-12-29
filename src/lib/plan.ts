
import type { PlatformId } from "./types";
import {
  normalizePlan,
  planHasPlatform,
  platformsForPlan,
  PLATFORM_MIN_PLAN,
  type PlanId,
} from "./features";

export type { PlanId };

export type BillingPeriod = "monthly" | "yearly";

export const YEARLY_DISCOUNT = 0.4;

export const BASIC_RETENTION_DISCOUNT = 0.4;

export interface RetentionOffer {
  plan: "basic";
  discountPercent: 40;
  appliesToNextInvoice: true;
  acceptedAt: string;
}

export function retentionNextMonthPrice(plan: PlanInfo): number {
  return roundMoney(plan.pricePerMonth * (1 - BASIC_RETENTION_DISCOUNT));
}

export interface PlanInfo {
  id: PlanId;
  name: string;
  pricePerMonth: number;
  firstMonthPrice?: number;
  tagline: string;
  platforms: PlatformId[];
  comingSoonPlatforms?: PlatformId[];
  features: string[];
  badge?: string;
}

export const PLANS: PlanInfo[] = [
  {
    id: "free",
    name: "Free",
    pricePerMonth: 0,
    tagline: "Start beaming to YouTube",
    platforms: platformsForPlan("free"),
    features: [
      "YouTube posting",
      "10 scheduled posts / month",
      "1 connected account",
      "Calendar & drafts",
      "Referral rewards",
    ],
  },
  {
    id: "basic",
    name: "Starter",
    pricePerMonth: 8,
    firstMonthPrice: 1,
    tagline: "YouTube + TikTok",
    platforms: platformsForPlan("basic"),
    features: [
      "YouTube + TikTok posting",
      "100 scheduled posts / month",
      "2 connected accounts",
      "Calendar, drafts & queue",
      "Referral rewards",
      "Cancel anytime",
    ],
  },
  {
    id: "creator",
    name: "Creator",
    pricePerMonth: 21,
    tagline: "All 4 video platforms",
    platforms: platformsForPlan("creator"),
    badge: "Most popular",
    features: [
      "All 4 video platforms: YouTube, TikTok, Instagram, Facebook",
      "Unlimited scheduled posts",
      "Unlimited connected accounts",
      "Calendar, drafts & queue",
      "Analytics",
      "Priority support",
      "Cancel anytime",
    ],
  },
  {
    id: "professional",
    name: "Pro",
    pricePerMonth: 50,
    tagline: "4 platforms + pro features",
    platforms: platformsForPlan("professional"),
    comingSoonPlatforms: ["x", "linkedin"],
    badge: "For pros & teams",
    features: [
      "All 4 video platforms: YouTube, TikTok, Instagram, Facebook",
      "LinkedIn included when it launches (coming soon)",
      "X included when it launches (coming soon)",
      "150 free X credits every 30 days (5 credits per X post)",
      "Unlimited scheduled posts",
      "Unlimited connected accounts",
      "Bulk upload & first comment",
      "Link-in-bio page",
      "Team seats",
      "Weekly report",
      "Advanced analytics",
      "Priority support",
      "Cancel anytime",
    ],
  },
];

export const REFERRAL_REWARDS: { friendPlan: PlanId; rewardPlan: PlanId }[] = [
  { friendPlan: "creator", rewardPlan: "basic" },
  { friendPlan: "professional", rewardPlan: "creator" },
];

export function referralRewardFor(friendPlan: PlanId): PlanInfo | null {
  const row = REFERRAL_REWARDS.find((r) => r.friendPlan === friendPlan);
  return row ? planInfo(row.rewardPlan) : null;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function yearlyPrice(plan: PlanInfo): number {
  return roundMoney(plan.pricePerMonth * 12 * (1 - YEARLY_DISCOUNT));
}

export function yearlyMonthlyEquivalent(plan: PlanInfo): number {
  return roundMoney(yearlyPrice(plan) / 12);
}

export function yearlySavings(plan: PlanInfo): number {
  return roundMoney(plan.pricePerMonth * 12 - yearlyPrice(plan));
}

export function periodPrice(plan: PlanInfo, period: BillingPeriod): number {
  return period === "yearly" ? yearlyPrice(plan) : plan.pricePerMonth;
}

export function formatMoney(n: number): string {
  return `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

export function planInfo(id: PlanId): PlanInfo {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}

export function planNeededFor(platform: PlatformId): PlanInfo {
  return planInfo(PLATFORM_MIN_PLAN[platform]);
}

export function planIncludes(plan: PlanId, platform: PlatformId): boolean {
  return planHasPlatform(plan, platform);
}

export { normalizePlan, platformsForPlan };

const STORAGE_KEY = "postbeam-plan-v1";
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
  retentionOffer?: RetentionOffer | null;
  paymentsCount?: number;
  subscribedAt?: string;
  lastCancelReason?: CancelReasonRecord | null;
}

function loadStored(): StoredPlan {
  const fallback: StoredPlan = { plan: "free", period: "monthly" };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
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
    const paymentsCount = 0;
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

export function loadPlan(): PlanId {
  return loadStored().plan;
}

export function loadBillingPeriod(): BillingPeriod {
  return loadStored().period;
}

export function loadRetentionOffer(): RetentionOffer | null {
  return loadStored().retentionOffer ?? null;
}

export function loadPaymentsCount(): number {
  return loadStored().paymentsCount ?? 0;
}

export function loadLastCancelReason(): CancelReasonRecord | null {
  return loadStored().lastCancelReason ?? null;
}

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

export function isRetentionEligible(): boolean {
  const stored = loadStored();
  return (
    stored.plan === "basic" &&
    stored.period === "monthly" &&
    (stored.paymentsCount ?? 0) >= 2 &&
    !stored.retentionOffer
  );
}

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

export function savePlan(plan: PlanId, period: BillingPeriod = "monthly"): void {
  if (typeof window === "undefined") return;
  const prev = loadStored();
  const sameSubscription = prev.plan === plan && prev.period === period;
  writeStored({
    plan,
    period: plan === "free" ? "monthly" : period,
    retentionOffer: null,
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
