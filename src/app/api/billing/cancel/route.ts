import { NextRequest, NextResponse } from "next/server";
import {
  hasActiveBachsSubscription,
  hasActivePaystackSubscription,
  requireBillingContext,
} from "@/lib/server/billing";
import {
  disablePaystackSubscription,
  paystackConfigured,
  PaystackApiError,
} from "@/lib/server/paystack";
import {
  BachsApiError,
  bachsConfigured,
  cancelBachsSubscription,
} from "@/lib/server/bachs";
import { recordCancelReasonDb, updateBillingState } from "@/lib/server/db";

export async function POST(request: NextRequest) {
  const ctx = await requireBillingContext(request);
  if (!ctx) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    reason?: string;
    detail?: string;
  };
  const reason = (body.reason ?? "").slice(0, 200);
  const detail = (body.detail ?? "").slice(0, 500);
  const { state } = ctx;
  if (reason) {
    await recordCancelReasonDb(state.memberId, reason, detail).catch(() => undefined);
  }

  // Paystack Nigeria subscription: disable = no further charge, access
  // until current_period_end, then subscription.disable downgrades.
  if (hasActivePaystackSubscription(state) && state.paystackSubscriptionCode) {
    if (!paystackConfigured() || !state.paystackEmailToken) {
      return NextResponse.json(
        { error: "Paystack cancellation is not available on the server right now. Contact support and we will cancel it for you — no further charge should be taken after you ask." },
        { status: 503 },
      );
    }
    try {
      await disablePaystackSubscription(
        state.paystackSubscriptionCode,
        state.paystackEmailToken,
      );
      await updateBillingState(state.memberId, { cancelAtPeriodEnd: true });
      return NextResponse.json({
        cancelled: true,
        immediate: false,
        provider: "paystack",
        currentPeriodEnd: state.currentPeriodEnd,
      });
    } catch (error) {
      if (error instanceof PaystackApiError) {
        return NextResponse.json(
          { error: `Paystack could not cancel the subscription: ${error.message}` },
          { status: 502 },
        );
      }
      return NextResponse.json(
        { error: "Cancellation failed. Your plan is unchanged — please try again." },
        { status: 500 },
      );
    }
  }
  // No live subscription (e.g. plan granted by Admin): downgrade now.
  if (!hasActiveBachsSubscription(state) || !state.bachsSubscriptionId) {
    await updateBillingState(state.memberId, {
      plan: "free",
      period: "monthly",
      subscriptionStatus: "canceled",
      cancelAtPeriodEnd: false,
    });
    return NextResponse.json({ cancelled: true, immediate: true });
  }
  if (!bachsConfigured()) {
    return NextResponse.json(
      { error: "Payments are not configured on the server, so the subscription could not be cancelled. Contact support." },
      { status: 503 },
    );
  }
  try {
    await cancelBachsSubscription(
      state.bachsSubscriptionId,
      reason ? `Customer requested cancellation: ${reason}` : "Customer requested cancellation",
    );
    // Access continues until current_period_end; the deleted webhook
    // downgrades the member to Free when the period actually ends.
    await updateBillingState(state.memberId, { cancelAtPeriodEnd: true });
    return NextResponse.json({
      cancelled: true,
      immediate: false,
      currentPeriodEnd: state.currentPeriodEnd,
    });
  } catch (error) {
    if (error instanceof BachsApiError) {
      return NextResponse.json(
        { error: `Bachs could not cancel the subscription: ${error.message}` },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { error: "Cancellation failed. Your plan is unchanged — please try again." },
      { status: 500 },
    );
  }
}
