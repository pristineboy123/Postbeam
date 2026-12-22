"use client";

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
import { isPlanId } from "./features";

function usePlanValue<T>(load: () => T, fallback: T): T {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    const refresh = () => setValue(load());
    refresh();
    window.addEventListener(PLAN_CHANGED_EVENT, refresh);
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
  if (session?.isOwner) return "professional";
  if (session?.signedIn) return isPlanId(session.plan) ? session.plan : "free";
  return plan;
}

export function useBillingPeriod(): BillingPeriod {
  const period = usePlanValue(loadBillingPeriod, "monthly");
  const session = useSession();
  if (session?.signedIn) {
    return session.billingPeriod === "yearly" ? "yearly" : "monthly";
  }
  return period;
}

export function useRetentionOffer(): RetentionOffer | null {
  return usePlanValue(loadRetentionOffer, null);
}

export function usePaymentsCount(): number {
  const count = usePlanValue(loadPaymentsCount, 0);
  const session = useSession();
  if (session?.signedIn) return session.paymentsCount ?? 0;
  return count;
}
