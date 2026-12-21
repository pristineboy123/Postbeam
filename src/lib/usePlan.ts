"use client";

/**
 * usePlan.ts — React hooks for the current subscription plan
 * and its billing period (monthly / yearly).
 * Same pattern as usePosts: load from localStorage on mount,
 * reload whenever the plan changes anywhere in the app.
 */

import { useEffect, useState } from "react";
import {
  loadBillingPeriod,
  loadPlan,
  loadPaymentsCount,
  loadRetentionOffer,
  PLAN_CHANGED_EVENT,
  type BillingPeriod,
  type PlanId,
  type RetentionOffer,
} from "./plan";
import { useSession } from "./useSession";

function usePlanValue<T>(load: () => T, fallback: T): T {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    const refresh = () => setValue(load());
    refresh();
    window.addEventListener(PLAN_CHANGED_EVENT, refresh);
    // "storage" fires when another browser tab changes localStorage.
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PLAN_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [load]);

  return value;
}

export function usePlan(): PlanId {
  const plan = usePlanValue(loadPlan, "free");
  const session = useSession();
  // The owner/admin account (postbeamhq@gmail.com) has access
  // to ALL plans: every platform and Professional feature is
  // unlocked for the creator, whatever the stored plan says.
  // Members are unaffected — their real plan still applies.
  if (session?.isOwner) return "professional";
  return plan;
}

export function useBillingPeriod(): BillingPeriod {
  return usePlanValue(loadBillingPeriod, "monthly");
}

/** Accepted Basic retention offer (40% off next invoice), if any. */
export function useRetentionOffer(): RetentionOffer | null {
  return usePlanValue(loadRetentionOffer, null);
}

/** Successful payments on the current subscription (preview). */
export function usePaymentsCount(): number {
  return usePlanValue(loadPaymentsCount, 0);
}
