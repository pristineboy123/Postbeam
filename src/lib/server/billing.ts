import { NextRequest } from "next/server";
import { getGoogleAuthConfig, readSession, type PostbeamSession } from "./auth";
import {
  getBillingStateForSession,
  listBillingPayments,
  paidAmountsForMember,
  upsertMemberDetailed,
  type BillingState,
} from "./db";
import { bachsConfigured, currentBachsEnvironment } from "./bachs";
import { currentPaystackEnvironment, paystackConfigured } from "./paystack";
import { normalizeBachsAmountUsd, subscriptionGrantsAccess } from "./bachsShared";

export interface BillingContext {
  session: PostbeamSession;
  state: BillingState;
  isOwner: boolean;
  siteUrl: string;
}

/** Resolve the signed-in member + billing state, or null when signed out. */
export async function requireBillingContext(
  request: NextRequest,
): Promise<BillingContext | null> {
  const config = getGoogleAuthConfig(request);
  const session = await readSession(request, config);
  if (!session) return null;
  await upsertMemberDetailed(session).catch(() => undefined);
  const state = await getBillingStateForSession(session).catch(() => null);
  if (!state) return null;
  return {
    session,
    state,
    isOwner: session.email.toLowerCase() === config.ownerEmail,
    siteUrl: config.siteUrl,
  };
}

export function hasActiveBachsSubscription(state: BillingState): boolean {
  return Boolean(
    state.bachsSubscriptionId &&
      state.subscriptionStatus &&
      subscriptionGrantsAccess(state.subscriptionStatus),
  );
}

export function hasActivePaystackSubscription(state: BillingState): boolean {
  return Boolean(
    state.paystackSubscriptionCode &&
      state.subscriptionStatus &&
      subscriptionGrantsAccess(state.subscriptionStatus),
  );
}

/** Any auto-renewing subscription (Bachs USD or Paystack NGN). */
export function hasActiveSubscription(state: BillingState): boolean {
  return hasActiveBachsSubscription(state) || hasActivePaystackSubscription(state);
}

/**
 * Starter-only 40% retention rule: Starter monthly, and both the $1 first
 * month and the $8 second month really paid (checked against recorded
 * Bachs invoices, never localStorage). A member who joined at full price
 * qualifies after two full $8 payments. One retention month ever.
 */
export async function retentionEligible(state: BillingState): Promise<boolean> {
  if (state.plan !== "basic" || state.period !== "monthly") return false;
  if (state.retentionState !== "none") return false;
  if (!hasActiveBachsSubscription(state) || state.cancelAtPeriodEnd) return false;
  const amounts = await paidAmountsForMember(state.memberId).catch(() => []);
  const paidIntro = amounts.some((a) => Math.abs(a - 1) < 0.005);
  const fullPayments = amounts.filter((a) => a >= 7.995).length;
  return (paidIntro && fullPayments >= 1) || fullPayments >= 2;
}

export async function billingStatusPayload(state: BillingState) {
  const [eligible, payments] = await Promise.all([
    retentionEligible(state),
    listBillingPayments(state.memberId).catch(() => []),
  ]);
  const prepaidActive = Boolean(
    state.prepaidPlan && state.prepaidUntil &&
      new Date(state.prepaidUntil).getTime() > Date.now(),
  );
  return {
    configured: bachsConfigured() || paystackConfigured(),
    environment: currentBachsEnvironment(),
    bachsConfigured: bachsConfigured(),
    paystackConfigured: paystackConfigured(),
    paystackEnvironment: currentPaystackEnvironment(),
    provider: state.billingProvider,
    subscriptionCurrency: state.subscriptionCurrency,
    // Effective plan for success/Billing display: a live NGN pass counts.
    plan: prepaidActive && state.plan === "free" ? state.prepaidPlan : state.plan,
    paidPlan: state.plan,
    prepaidPlan: prepaidActive ? state.prepaidPlan : null,
    prepaidUntil: prepaidActive ? state.prepaidUntil : null,
    period: state.period,
    subscriptionStatus: state.subscriptionStatus,
    subscriptionAmount: state.subscriptionAmount,
    currentPeriodEnd: state.currentPeriodEnd,
    cancelAtPeriodEnd: state.cancelAtPeriodEnd,
    paymentsCount: state.paymentsCount,
    retentionEligible: eligible,
    retentionState: state.retentionState,
    payments: payments.map((p) => ({
      id: p.id,
      kind: p.kind,
      status: p.status,
      amount: p.amount,
      currency: p.currency,
      // Canonical USD for display conversion; repairs historical rows that
      // stored a local-currency settlement figure as if it were dollars.
      amountUsd: normalizeBachsAmountUsd({
        amount: p.amount, currency: p.currency, kind: p.kind, reference: p.id,
      }),
      plan: p.plan,
      period: p.period,
      environment: p.environment,
      paidAt: p.paidAt,
    })),
  };
}
