import { NextRequest, NextResponse } from "next/server";
import {
  hasActiveBachsSubscription,
  hasActivePaystackSubscription,
  hasActiveSubscription,
  requireBillingContext,
} from "@/lib/server/billing";
import {
  createPaystackCheckout,
  paystackConfigured,
  PaystackApiError,
  PaystackNotConfiguredError,
} from "@/lib/server/paystack";
import { chooseNigeriaProvider } from "@/lib/server/paystackShared";
import {
  BachsApiError,
  BachsNotConfiguredError,
  bachsConfigured,
  createBachsCheckout,
  switchBachsSubscriptionProduct,
} from "@/lib/server/bachs";
import {
  isRegionalCurrency,
  paymentMethodTypesFor,
  regionalSku,
  standardSku,
  type BillingPeriodId,
  type PaidPlanId,
} from "@/lib/server/bachsShared";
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
  if (!bachsConfigured() && !paystackConfigured()) {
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
    currency?: string;
    provider?: string;
  };
  // Nigeria plans: Paystack auto-renew only. Bachs is not offered; if
  // Paystack keys are missing, Nigeria plan checkout is unavailable.
  const nigeriaProvider = chooseNigeriaProvider({
    currency: body.currency,
    requested: body.provider,
    paystackConfigured: paystackConfigured(),
  });
  // Regional currencies Bachs collects (NGN, GBP, EUR, CAD, AUD, GHS,
  // KES, TZS, UGX, RWF, MWK, ZMW, XAF, XOF) buy a one-time plan pass in
  // that currency — Bachs subscriptions auto-renew on USD cards only, so
  // a regional payment grants a fixed period and is paid again to renew.
  // Currencies Bachs does not collect (ZAR, INR, ...) fall back to the
  // USD subscription. Currency comes from the selected display currency.
  if (nigeriaProvider === "unavailable") {
    return NextResponse.json(
      { error: "Nigeria plan checkout is unavailable right now because Paystack is not configured — nothing was charged." },
      { status: 503 },
    );
  }
  const regionalCurrency = isRegionalCurrency(body.currency)
    ? String(body.currency).toUpperCase()
    : null;
  const plan = PAID_PLANS.find((p) => p === body.plan);
  const period: BillingPeriodId = body.period === "yearly" ? "yearly" : "monthly";
  if (!plan) {
    return NextResponse.json({ error: "Unknown plan." }, { status: 400 });
  }
  const { state } = ctx;

  try {
    if (nigeriaProvider === "paystack") {
      if (hasActiveBachsSubscription(state)) {
        return NextResponse.json(
          { error: "You already have an auto-renewing Bachs subscription. Cancel it and let it end first, then subscribe with Paystack — this avoids paying twice." },
          { status: 409 },
        );
      }
      const prepaidActive = Boolean(
        state.prepaidPlan && state.prepaidUntil &&
          new Date(state.prepaidUntil).getTime() > Date.now(),
      );
      if (prepaidActive) {
        return NextResponse.json(
          { error: `Your current plan is paid until ${new Date(state.prepaidUntil as string).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Subscribe with Paystack after it ends.` },
          { status: 409 },
        );
      }
      if (state.cancelAtPeriodEnd && hasActiveSubscription(state)) {
        return NextResponse.json(
          { error: "Your subscription is set to cancel at the end of the paid period. You keep your plan until then; subscribe again after it ends." },
          { status: 409 },
        );
      }
      const switching = hasActivePaystackSubscription(state)
        ? state.paystackSubscriptionCode
        : null;
      if (switching && state.plan === plan && state.period === period) {
        return NextResponse.json({ error: "You are already on this plan." }, { status: 409 });
      }
      const intro = plan === "basic" && period === "monthly" && !state.introUsed && !switching;
      const checkout = await createPaystackCheckout({
        plan,
        period,
        memberId: state.memberId,
        email: ctx.session.email,
        siteUrl: ctx.siteUrl,
        intro,
        switchFromSubscriptionCode: switching,
      });
      return NextResponse.json({
        checkoutUrl: checkout.checkoutUrl,
        currency: "NGN",
        provider: "paystack",
      });
    }
    if (regionalCurrency) {
      if (!bachsConfigured()) {
        return NextResponse.json(
          { error: "Bachs checkout is not configured yet — nothing was charged." },
          { status: 503 },
        );
      }
      if (hasActiveSubscription(state)) {
        return NextResponse.json(
          { error: "You already have an auto-renewing subscription. Cancel it and let it end first, then pay one-time in your regional currency — this avoids paying twice." },
          { status: 409 },
        );
      }
      const rank: Record<string, number> = { basic: 1, creator: 2, professional: 3 };
      const prepaidActive = Boolean(
        state.prepaidPlan && state.prepaidUntil &&
          new Date(state.prepaidUntil).getTime() > Date.now(),
      );
      if (prepaidActive && (rank[plan] ?? 0) < (rank[state.prepaidPlan as string] ?? 0)) {
        return NextResponse.json(
          { error: `Your current plan runs until ${new Date(state.prepaidUntil as string).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. You can buy a lower plan after it ends, or upgrade now.` },
          { status: 409 },
        );
      }
      const baseSku =
        plan === "basic" && period === "monthly" && !state.introUsed
          ? "basic-intro-monthly"
          : standardSku(plan, period);
      const reference = `regional-plan-${state.memberId}-${plan}-${period}-${regionalCurrency}-${crypto.randomUUID()}`;
      const checkout = await createBachsCheckout({
        sku: regionalSku(baseSku, regionalCurrency),
        memberId: state.memberId,
        email: ctx.session.email,
        name: ctx.session.name,
        bachsCustomerId: state.bachsCustomerId,
        plan,
        period,
        siteUrl: ctx.siteUrl,
        reference,
        billingCurrency: regionalCurrency,
        paymentMethodTypes: paymentMethodTypesFor(regionalCurrency),
        metadata: { kind: "prepaid_plan", currency: regionalCurrency, prepaid_reference: reference },
      });
      return NextResponse.json({ checkoutUrl: checkout.checkoutUrl, currency: regionalCurrency });
    }
    // Already subscribed: switch the existing subscription instead of
    // starting a second one. Bachs prorates the difference.
    if (hasActivePaystackSubscription(state)) {
      return NextResponse.json(
        { error: "You already have an auto-renewing Paystack subscription in naira. Cancel it in Billing and let it end first, then subscribe in USD — this avoids paying twice." },
        { status: 409 },
      );
    }
    if (!bachsConfigured()) {
      return NextResponse.json(
        { error: "Bachs checkout is not configured yet — nothing was charged." },
        { status: 503 },
      );
    }
    if (hasActiveBachsSubscription(state) && state.bachsSubscriptionId) {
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
    if (error instanceof PaystackNotConfiguredError) {
      return NextResponse.json(
        { error: "Nigeria plan checkout is unavailable right now because Paystack is not configured — nothing was charged." },
        { status: 503 },
      );
    }
    if (error instanceof PaystackApiError) {
      return NextResponse.json(
        { error: `Paystack could not start checkout: ${error.message}` },
        { status: 502 },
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
