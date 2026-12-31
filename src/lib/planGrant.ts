/**
 * Owner-granted plans with optional duration limits.
 *
 * A grant is a layer on top of the member's paid (Flutterwave) plan and any
 * referral reward: the effective plan is always the highest of the three
 * while each is live. An expired grant simply stops counting on read —
 * no cron job is needed — and the member falls back to their paid/reward/
 * Free plan automatically. A grant with no expiry is permanent until the
 * owner removes it. Grants can never lower a member below their paid plan.
 */
export type GrantPlanId = "free" | "basic" | "creator" | "professional";
export type PlanSource = "owner" | "paid" | "prepaid" | "granted" | "referral" | "free";

const RANK: Record<GrantPlanId, number> = {
  free: 0,
  basic: 1,
  creator: 2,
  professional: 3,
};

export function normalizeGrantPlan(value: unknown): GrantPlanId {
  return value === "basic" || value === "creator" || value === "professional"
    ? value
    : "free";
}

export const GRANT_DURATION_PRESETS = [
  { id: "1-week", label: "1 week", days: 7 },
  { id: "2-weeks", label: "2 weeks", days: 14 },
  { id: "1-month", label: "1 month", days: 30 },
  { id: "2-months", label: "2 months", days: 60 },
  { id: "3-months", label: "3 months", days: 90 },
  { id: "6-months", label: "6 months", days: 180 },
  { id: "1-year", label: "1 year", days: 365 },
] as const;

export const MAX_GRANT_DAYS = 3650;

function toMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (!value) return 0;
  const ms = new Date(String(value)).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/** A grant is live when a plan is set and it has no expiry or a future one. */
export function grantIsActive(
  grantedPlan: unknown,
  grantUntil: unknown,
  now: number = Date.now(),
): boolean {
  if (normalizeGrantPlan(grantedPlan) === "free") return false;
  if (!grantUntil) return true; // permanent grant
  return toMs(grantUntil) > now;
}

export interface EffectivePlan {
  plan: GrantPlanId;
  source: PlanSource;
  /** Expiry of the winning layer, when it has one (grant/referral). */
  until: string | null;
}

export function resolveEffectivePlan(input: {
  paidPlan?: unknown;
  rewardPlan?: unknown;
  rewardUntil?: unknown;
  grantedPlan?: unknown;
  grantUntil?: unknown;
  /** One-time NGN plan pass (Flutterwave cannot auto-renew naira). */
  prepaidPlan?: unknown;
  prepaidUntil?: unknown;
  isOwner?: boolean;
  now?: number;
}): EffectivePlan {
  const now = input.now ?? Date.now();
  if (input.isOwner) return { plan: "professional", source: "owner", until: null };

  const paid = normalizeGrantPlan(input.paidPlan);
  let best: EffectivePlan = {
    plan: paid,
    source: paid === "free" ? "free" : "paid",
    until: null,
  };

  const prepaidUntilMs = toMs(input.prepaidUntil);
  if (input.prepaidPlan && prepaidUntilMs > now) {
    const prepaid = normalizeGrantPlan(input.prepaidPlan);
    if (RANK[prepaid] > RANK[best.plan]) {
      best = {
        plan: prepaid,
        source: "prepaid",
        until: new Date(prepaidUntilMs).toISOString(),
      };
    }
  }

  const rewardUntilMs = toMs(input.rewardUntil);
  if (input.rewardPlan && rewardUntilMs > now) {
    const reward = normalizeGrantPlan(input.rewardPlan);
    if (RANK[reward] > RANK[best.plan]) {
      best = {
        plan: reward,
        source: "referral",
        until: new Date(rewardUntilMs).toISOString(),
      };
    }
  }

  if (grantIsActive(input.grantedPlan, input.grantUntil, now)) {
    const grant = normalizeGrantPlan(input.grantedPlan);
    // Grant wins ties over a referral reward (owner intent), but never
    // replaces the paid source when the paid plan is already as high.
    if (RANK[grant] > RANK[best.plan] || (RANK[grant] === RANK[best.plan] && best.source === "referral")) {
      best = {
        plan: grant,
        source: "granted",
        until: input.grantUntil ? new Date(toMs(input.grantUntil)).toISOString() : null,
      };
    }
  }

  return best;
}

export interface GrantExpiryResult {
  ok: boolean;
  /** ISO expiry, or null for a permanent (no-expiry) grant. */
  until: string | null;
  error: string | null;
}

/**
 * Work out a grant expiry from the owner's choice. Exactly one of
 * permanent / durationDays / expiresAt is expected. With `extendFrom`
 * (the current grant expiry) a duration extends from that date instead
 * of from today.
 */
export function computeGrantExpiry(input: {
  permanent?: unknown;
  durationDays?: unknown;
  expiresAt?: unknown;
  extendFrom?: unknown;
  now?: number;
}): GrantExpiryResult {
  const now = input.now ?? Date.now();
  if (input.permanent === true) return { ok: true, until: null, error: null };

  if (input.expiresAt) {
    const ms = toMs(input.expiresAt);
    if (!ms) return { ok: false, until: null, error: "That expiry date is not valid." };
    if (ms <= now) return { ok: false, until: null, error: "The expiry date must be in the future." };
    if (ms - now > MAX_GRANT_DAYS * 86_400_000) {
      return { ok: false, until: null, error: "Expiry is too far away — use No expiry for a permanent grant." };
    }
    return { ok: true, until: new Date(ms).toISOString(), error: null };
  }

  const days = Number(input.durationDays);
  if (!Number.isInteger(days) || days < 1 || days > MAX_GRANT_DAYS) {
    return {
      ok: false,
      until: null,
      error: `Choose a duration between 1 and ${MAX_GRANT_DAYS} days, a future date, or No expiry.`,
    };
  }
  const extendMs = toMs(input.extendFrom);
  const base = extendMs > now ? extendMs : now;
  return { ok: true, until: new Date(base + days * 86_400_000).toISOString(), error: null };
}

/** Human countdown for Admin/member display, e.g. "6 days left". */
export function grantCountdown(until: unknown, now: number = Date.now()): string {
  if (!until) return "no expiry";
  const ms = toMs(until) - now;
  if (ms <= 0) return "expired";
  const days = Math.ceil(ms / 86_400_000);
  if (days === 1) return "1 day left";
  if (days < 30) return `${days} days left`;
  const months = Math.round(days / 30);
  return months === 1 ? "about 1 month left" : `about ${months} months left`;
}
