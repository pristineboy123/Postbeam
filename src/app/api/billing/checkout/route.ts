import { NextRequest, NextResponse } from "next/server";
import {
  hasActiveSubscription,
  requireBillingContext,
} from "@/lib/server/billing";
import {
  BachsApiError,
  BachsNotConfiguredError,
  bachsConfigured,
  createBachsCheckout,
  switchBachsSubscriptionProduct,
} from "@/lib/server/bachs";
import { standardSku, type BillingPeriodId, type PaidPlanId } from "@/lib/server/bachsShared";
import { updateBillingState } from "@/lib/server/db";

const PAID_PLANS: PaidPlanId[] = ["basic", "creator", "professional"];

export async function POST(request: NextRequest) {
  const ctx = await requireBillingContext(request);
  if (!ctx) {
    return NextResponse.json(
      { error: "Sign in with Google first, then choose a plan." },
      { status: 401 },
    );
  }
  if (!bachsConfigured()) {
    return NextResponse.json(
      { error: "Payments are not configured yet — no checkout was created and nothing was charged." },
      { status: 503 },
    );
  }
  if (ctx.isOwner) {
    return NextResponse.json(
      { error: "Owner account already has every plan unlocked." },
      { status: 400 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as {
    plan?: string;
    period?: string;
  };
  const plan = PAID_PLANS.find((p) => p === body.plan);
  const period: BillingPeriodId = body.period === "yearly" ? "yearly" : "monthly";
  if (!plan) {
    return NextResponse.json({ error: "Unknown plan." }, { status: 400 });
  }
  const { state } = ctx;

  try {
    // Already subscribed: switch the existing subscription instead of
    // starting a second one. Bachs prorates the difference.
    if (hasActiveSubscription(state) && state.bachsSubscriptionId) {
      if (state.plan === plan && state.period === period && !state.cancelAtPeriodEnd) {
        return NextResponse.json(
          { error: "You are already on this plan." },
          { status: 409 },
        );
      }
      if (state.cancelAtPeriodEnd) {
        return NextResponse.json(
          {
            error:
              "Your subscription is set to cancel at the end of the paid period. You keep your plan until then; subscribe again after it ends, or contact support to undo the cancellation.",
          },
          { status: 409 },
        );
      }
      await switchBachsSubscriptionProduct(
        state.bachsSubscriptionId,
        standardSku(plan, period),
        "invoice_now",
      );
      // Webhook will confirm; update optimistically so the UI is correct
      // even if the webhook is a few seconds behind.
      await updateBillingState(state.memberId, { plan, period });
      return NextResponse.json({ switched: true, plan, period });
    }

    const sku =
      plan === "basic" && period === "monthly" && !state.introUsed
        ? "basic-intro-monthly"
        : standardSku(plan, period);
    const checkout = await createBachsCheckout({
      sku,
      memberId: state.memberId,
      email: ctx.session.email,
      name: ctx.session.name,
      bachsCustomerId: state.bachsCustomerId,
      plan,
      period,
      siteUrl: ctx.siteUrl,
    });
    return NextResponse.json({ checkoutUrl: checkout.checkoutUrl });
  } catch (error) {
    if (error instanceof BachsNotConfiguredError) {
      return NextResponse.json(
        { error: "Payments are not configured yet — nothing was charged." },
        { status: 503 },
      );
    }
    if (error instanceof BachsApiError) {
      return NextResponse.json(
        { error: `Bachs could not start checkout: ${error.message}` },
        { status: 502 },
      );
    }
    console.error("[postbeam] checkout failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { error: "Checkout could not be started. Nothing was charged — please try again." },
      { status: 500 },
    );
  }
}
