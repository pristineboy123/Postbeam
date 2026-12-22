import { NextRequest, NextResponse } from "next/server";
import { hasActiveSubscription, requireBillingContext } from "@/lib/server/billing";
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

  // No live Bachs subscription (e.g. plan granted by Admin): downgrade now.
  if (!hasActiveSubscription(state) || !state.bachsSubscriptionId) {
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
