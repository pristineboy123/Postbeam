import type { PlatformId } from "./types";

export type PlanId = "free" | "basic" | "creator" | "professional";

export const PLAN_ORDER: PlanId[] = ["free", "basic", "creator", "professional"];

export const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  basic: 1,
  creator: 2,
  professional: 3,
};

export function isPlanId(value: unknown): value is PlanId {
  return value === "free" || value === "basic" || value === "creator" || value === "professional";
}

export function normalizePlan(value: unknown): PlanId {
  return isPlanId(value) ? value : "free";
}

export const PLATFORM_MIN_PLAN: Record<PlatformId, PlanId> = {
  youtube: "free",
  tiktok: "basic",
  instagram: "creator",
  facebook: "creator",
  x: "professional",
  linkedin: "professional",
};

export type FeatureId =
  | "calendarDrafts"
  | "queue"
  | "referrals"
  | "captionTemplates"
  | "analytics"
  | "prioritySupport"
  | "bulkUpload"
  | "firstComment"
  | "linkInBio"
  | "teamSeats"
  | "weeklyReport"
  | "advancedAnalytics";

export interface FeatureInfo {
  id: FeatureId;
  label: string;
  minPlan: PlanId;
}

export const FEATURES: FeatureInfo[] = [
  { id: "calendarDrafts", label: "Calendar & drafts", minPlan: "free" },
  { id: "referrals", label: "Referral rewards", minPlan: "free" },
  { id: "queue", label: "Posting queue", minPlan: "basic" },
  { id: "captionTemplates", label: "Caption templates", minPlan: "creator" },
  { id: "analytics", label: "Analytics", minPlan: "creator" },
  { id: "prioritySupport", label: "Priority support", minPlan: "creator" },
  { id: "bulkUpload", label: "Bulk upload", minPlan: "professional" },
  { id: "firstComment", label: "First comment", minPlan: "professional" },
  { id: "linkInBio", label: "Link-in-bio page", minPlan: "professional" },
  { id: "teamSeats", label: "Team seats", minPlan: "professional" },
  { id: "weeklyReport", label: "Weekly report", minPlan: "professional" },
  { id: "advancedAnalytics", label: "Advanced analytics", minPlan: "professional" },
];

export const FEATURE_MIN_PLAN: Record<FeatureId, PlanId> = Object.fromEntries(
  FEATURES.map((f) => [f.id, f.minPlan]),
) as Record<FeatureId, PlanId>;

export function featureInfo(id: FeatureId): FeatureInfo {
  return FEATURES.find((f) => f.id === id) ?? FEATURES[0];
}

export const PLAN_LIMITS: Record<PlanId, { scheduledPerMonth: number; connectedAccounts: number }> = {
  free: { scheduledPerMonth: 10, connectedAccounts: 1 },
  basic: { scheduledPerMonth: 100, connectedAccounts: 2 },
  creator: { scheduledPerMonth: Infinity, connectedAccounts: Infinity },
  professional: { scheduledPerMonth: Infinity, connectedAccounts: Infinity },
};

export function planAtLeast(plan: PlanId, minPlan: PlanId): boolean {
  return PLAN_RANK[plan] >= PLAN_RANK[minPlan];
}

export function planHasPlatform(plan: PlanId, platform: PlatformId): boolean {
  return planAtLeast(plan, PLATFORM_MIN_PLAN[platform]);
}

export function planHasFeature(plan: PlanId, feature: FeatureId): boolean {
  return planAtLeast(plan, FEATURE_MIN_PLAN[feature]);
}

export function platformsForPlan(plan: PlanId): PlatformId[] {
  return (Object.keys(PLATFORM_MIN_PLAN) as PlatformId[]).filter(
    (p) => p !== "x" && p !== "linkedin" && planHasPlatform(plan, p),
  );
}
