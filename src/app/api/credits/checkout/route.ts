import { NextRequest, NextResponse } from "next/server";
import { requireBillingContext } from "@/lib/server/billing";
import { BachsApiError, BachsNotConfiguredError, bachsConfigured, createBachsCheckout } from "@/lib/server/bachs";
import { getMemberForSession } from "@/lib/server/db";
import { xCreditPack } from "@/lib/xCredits";
import { isRegionalCurrency, paymentMethodTypesFor, regionalSku } from "@/lib/server/bachsShared";

export async function POST(request: NextRequest) {
  const ctx = await requireBillingContext(request);
  if (!ctx) return NextResponse.json({ error: "Sign in with Google first." }, { status: 401 });
  const member = await getMemberForSession(ctx.session).catch(() => null);
  const plan = ctx.isOwner ? "professional" : (member?.plan ?? ctx.state.plan);
  if (plan !== "professional") {
    return NextResponse.json({ error: "X credits are for the Pro plan only. Upgrade to Pro first." }, { status: 403 });
  }
  if (!bachsConfigured()) {
    return NextResponse.json({ error: "Payments are not configured yet — nothing was charged." }, { status: 503 });
  }
  const body = (await request.json().catch(() => ({}))) as { credits?: number; currency?: string };
  const regionalCurrency = isRegionalCurrency(body.currency)
    ? String(body.currency).toUpperCase()
    : null;
  const pack = xCreditPack(body.credits);
  if (!pack) return NextResponse.json({ error: "Choose 100, 200 or 500 credits." }, { status: 400 });
  // Stable reference for this exact purchase: carried in checkout metadata
  // so every Bachs success event for it grants once, and returned to the
  // browser so the return page can confirm this grant in the ledger.
  const creditReference = `x-credit-purchase-${pack.credits}-${crypto.randomUUID()}`;
  try {
    const checkout = await createBachsCheckout({
      sku: regionalCurrency ? regionalSku(pack.sku, regionalCurrency) : pack.sku,
      memberId: ctx.state.memberId,
      email: ctx.session.email,
      name: ctx.session.name,
      bachsCustomerId: ctx.state.bachsCustomerId,
      plan: "professional",
      period: "monthly",
      siteUrl: ctx.siteUrl,
      metadata: { kind: "x_credits", credits: String(pack.credits), credit_reference: creditReference },
      successPath: `/billing/success?kind=x_credits&credits=${pack.credits}`,
      reference: creditReference,
      ...(regionalCurrency
        ? { billingCurrency: regionalCurrency, paymentMethodTypes: paymentMethodTypesFor(regionalCurrency) }
        : {}),
    });
    return NextResponse.json({ checkoutUrl: checkout.checkoutUrl, checkoutId: checkout.checkoutId, creditReference, credits: pack.credits });
  } catch (error) {
    if (error instanceof BachsNotConfiguredError) {
      return NextResponse.json({ error: "Payments are not configured yet — nothing was charged." }, { status: 503 });
    }
    if (error instanceof BachsApiError) {
      return NextResponse.json({ error: `Bachs could not start checkout: ${error.message}` }, { status: 502 });
    }
    console.error("[postbeam] credits checkout failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Checkout could not be started. Nothing was charged." }, { status: 500 });
  }
}
