import { NextRequest, NextResponse } from "next/server";
import { requireBillingContext } from "@/lib/server/billing";
import { BachsApiError, currentBachsEnvironment, getBachsCheckoutSession } from "@/lib/server/bachs";
import { creditsForAmountUsd, extractAmount, parseCreditPurchaseEvent } from "@/lib/server/bachsShared";
import { addPurchasedXCredits, getXCreditState, recordBillingPayment } from "@/lib/server/db";

/**
 * Server-side reconciliation for an X-credit checkout: fetch the session
 * from Bachs with our secret key and grant only on verified paid status.
 * Covers a delayed/missed webhook (common while sandbox webhook
 * destinations are being set up). Never grants from a client claim alone:
 * the Bachs session must carry our unguessable credit reference (or
 * metadata naming this member) and the pack amount.
 */
export async function POST(request: NextRequest) {
  const ctx = await requireBillingContext(request);
  if (!ctx) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as {
    checkoutId?: string;
    reference?: string;
  };
  const checkoutId = typeof body.checkoutId === "string" ? body.checkoutId.trim() : "";
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  if (!checkoutId || checkoutId.length > 200) {
    return NextResponse.json({ status: "unknown", error: "No checkout to check." }, { status: 400 });
  }
  let session: Record<string, unknown>;
  try {
    session = await getBachsCheckoutSession(checkoutId);
  } catch (error) {
    const code = error instanceof BachsApiError ? `bachs_${error.status}` : "bachs_unreachable";
    console.warn(`[postbeam] credit reconcile lookup failed: ${code}`);
    // Not found in the CURRENT environment: typically a sandbox checkout
    // created before the live key swap. It can never confirm now, so tell
    // the client to clear the pending banner instead of retrying forever.
    if (error instanceof BachsApiError && (error.status === 404 || error.status === 410)) {
      return NextResponse.json({
        status: "stale",
        error: "This checkout was created in test mode and cannot be confirmed now that payments are live.",
        environment: currentBachsEnvironment(),
      });
    }
    return NextResponse.json({ status: "unknown", error: "Could not check with Bachs yet." }, { status: 502 });
  }
  const status = String(session.status ?? "").toLowerCase();
  const paymentStatus = String(session.payment_status ?? "").toLowerCase();
  const parsed = parseCreditPurchaseEvent("checkout.completed", {
    ...session,
    checkout_id: checkoutId,
    // Retrieve shape: status completed + payment_status succeeded when paid.
    payment_status: paymentStatus === "succeeded" ? "paid" : paymentStatus,
  });
  const amount = extractAmount(session);
  const credits = parsed.credits ?? creditsForAmountUsd(amount);
  const sessionReference = typeof session.reference === "string" ? session.reference : null;
  const metadata = (session.metadata ?? {}) as Record<string, unknown>;
  const metadataMember = typeof metadata.member_id === "string" ? metadata.member_id : null;
  const customer = (session.customer ?? {}) as Record<string, unknown>;
  const details = (session.customer_details ?? {}) as Record<string, unknown>;
  const email = String(customer.email ?? details.email ?? "").toLowerCase();
  const identityOk =
    (reference !== "" && (sessionReference === reference || parsed.reference === reference)) ||
    metadataMember === ctx.state.memberId;
  const emailOk = !email || email === ctx.session.email.toLowerCase();
  const currency = String(session.currency ?? "USD").toUpperCase();

  if (status === "expired" || status === "cancelled" || status === "canceled") {
    return NextResponse.json({ status: "abandoned", environment: currentBachsEnvironment() });
  }
  if (!parsed.paid || status !== "completed") {
    return NextResponse.json({ status: "pending", environment: currentBachsEnvironment() });
  }
  if (!credits || !identityOk || !emailOk || currency !== "USD") {
    console.warn(
      `[postbeam] credit reconcile refused: credits=${credits ?? "none"} identity=${identityOk} email=${emailOk} currency=${currency}`,
    );
    return NextResponse.json({ status: "unmatched", error: "This checkout does not match your account." }, { status: 409 });
  }
  const grantReference = parsed.reference ?? reference;
  const granted = await addPurchasedXCredits(ctx.state.memberId, credits, grantReference, credits / 10);
  await recordBillingPayment({
    id: `x-credits-${grantReference}`,
    memberId: ctx.state.memberId, subscriptionId: null,
    environment: currentBachsEnvironment() ?? "sandbox",
    kind: "x_credits", status: "paid",
    amount: credits / 10, currency: "USD",
    plan: "professional", period: null,
  }).catch(() => undefined);
  const state = await getXCreditState(ctx.state.memberId).catch(() => null);
  return NextResponse.json({
    status: "paid", granted, credits,
    balance: state?.balance ?? null,
    environment: currentBachsEnvironment(),
  });
}
