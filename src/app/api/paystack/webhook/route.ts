import { NextRequest, NextResponse } from "next/server";
import {
  createPaystackSubscription,
  currentPaystackEnvironment,
  disablePaystackSubscription,
  paystackConfigured,
  paystackSecretForWebhook,
  paystackWebhookSecret,
} from "@/lib/server/paystack";
import {
  addBillingPeriod,
  mapPaystackStatus,
  parsePaystackCharge,
  parsePaystackSubscription,
  paystackPlan,
  paystackPlanByAmountInterval,
  paystackStatusGrantsAccess,
  verifyPaystackSignature,
  PAYSTACK_INTRO,
} from "@/lib/server/paystackShared";
import {
  billingEventProcessed,
  ensureProFreeXCredits,
  findBillingMember,
  markBillingEventProcessed,
  recordBillingPayment,
  updateBillingState,
  type BillingState,
} from "@/lib/server/db";

/**
 * Paystack webhook endpoint. Register in Paystack Dashboard →
 * Developers → API configuration → Webhook URL:
 *   https://www.postbeamhq.com/api/paystack/webhook
 * (test and live separately). Signature verified with the secret key
 * (legacy x-paystack-signature) and, when PAYSTACK_WEBHOOK_SECRET is
 * set, the newer Paystack-Signature whsec_ scheme.
 *
 * Access is granted here, never from the success redirect.
 * Events: charge.success, subscription.create, subscription.not_renew,
 * subscription.disable, invoice.create, invoice.update,
 * invoice.payment_failed.
 */

type Json = Record<string, unknown>;
function asObject(v: unknown): Json {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
}
function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

async function memberForCharge(data: Json): Promise<BillingState | null> {
  const charge = parsePaystackCharge(data);
  return findBillingMember({
    memberId: charge.memberId,
    email: charge.customerEmail,
    paystackCustomerCode: charge.customerCode,
  });
}

async function handleChargeSuccess(data: Json) {
  const charge = parsePaystackCharge(data);
  if (!charge.paid) return;
  const member = await memberForCharge(data);
  if (!member) {
    console.warn("[postbeam] Paystack charge.success: member_not_found");
    return;
  }
  const env = currentPaystackEnvironment() ?? "test";
  const amountNgn = charge.amountKobo != null ? charge.amountKobo / 100 : 0;

  // Renewal charges carry no Postbeam metadata: identify by the member's
  // live Paystack subscription + amount. First payments carry metadata.
  const isOurCheckout = charge.kind === "paystack_plan" || charge.kind === "paystack_intro";
  const planItem = charge.plan
    ? paystackPlan(charge.plan, charge.period)
    : paystackPlanByAmountInterval(charge.amountKobo, null) ??
      (member.plan !== "free"
        ? paystackPlan(member.plan as "basic" | "creator" | "professional",
            member.period === "yearly" ? "yearly" : "monthly")
        : null);
  if (!planItem) {
    console.warn("[postbeam] Paystack charge.success: plan_unknown");
    return;
  }
  // Amount guard: never grant on a mismatched amount.
  const expectedKobo = charge.intro ? PAYSTACK_INTRO.amountKobo : planItem.amountKobo;
  if (charge.amountKobo !== expectedKobo || (charge.currency && charge.currency !== "NGN")) {
    console.warn("[postbeam] Paystack charge.success: amount_mismatch");
    return;
  }

  const paidAt = charge.paidAt ? new Date(charge.paidAt) : new Date();
  const periodStart = Number.isFinite(paidAt.getTime()) ? paidAt : new Date();
  const nextBilling = addBillingPeriod(periodStart, planItem.period);

  await recordBillingPayment({
    id: `paystack-${charge.reference ?? `${member.memberId}-${periodStart.getTime()}`}`,
    memberId: member.memberId,
    subscriptionId: member.paystackSubscriptionCode,
    environment: env === "live" ? "live" : "sandbox",
    kind: "invoice",
    status: "paid",
    amount: amountNgn,
    currency: "NGN",
    plan: planItem.plan,
    period: planItem.period,
    paidAt: periodStart.toISOString(),
  });

  if (charge.intro) {
    // ₦1,600 first month paid: grant Starter now and create the deferred
    // ₦12,400/mo subscription (first debit one month out) on this card.
    let subscriptionCode: string | null = null;
    let emailToken: string | null = null;
    let deferredNext: string | null = null;
    if (charge.customerCode && charge.authorizationCode && charge.authorizationReusable) {
      try {
        const sub = await createPaystackSubscription({
          customerCode: charge.customerCode,
          authorizationCode: charge.authorizationCode,
          plan: "basic",
          period: "monthly",
          startDate: nextBilling,
        });
        subscriptionCode = sub.subscriptionCode;
        emailToken = sub.emailToken;
        deferredNext = sub.nextPaymentDate;
      } catch (error) {
        // Access still grants for the paid month; log for follow-up so
        // the deferred subscription can be created manually if needed.
        console.error("[postbeam] Paystack intro deferred subscription failed:",
          error instanceof Error ? error.message : "unknown");
      }
    } else {
      console.warn("[postbeam] Paystack intro: no reusable authorization for deferred subscription");
    }
    await updateBillingState(member.memberId, {
      plan: "basic",
      period: "monthly",
      billingProvider: "paystack",
      subscriptionCurrency: "NGN",
      paystackCustomerCode: charge.customerCode ?? undefined,
      paystackSubscriptionCode: subscriptionCode ?? undefined,
      paystackEmailToken: emailToken ?? undefined,
      subscriptionStatus: "active",
      subscriptionAmount: paystackPlan("basic", "monthly").usdAmount,
      subscriptionStartedAt: periodStart.toISOString(),
      currentPeriodStart: periodStart.toISOString(),
      currentPeriodEnd: deferredNext ?? nextBilling.toISOString(),
      cancelAtPeriodEnd: false,
      introUsed: true,
    });
  } else {
    await updateBillingState(member.memberId, {
      plan: planItem.plan,
      period: planItem.period,
      billingProvider: "paystack",
      subscriptionCurrency: "NGN",
      paystackCustomerCode: charge.customerCode ?? undefined,
      subscriptionStatus: "active",
      subscriptionAmount: planItem.usdAmount,
      subscriptionStartedAt: isOurCheckout ? periodStart.toISOString() : undefined,
      currentPeriodStart: periodStart.toISOString(),
      currentPeriodEnd: nextBilling.toISOString(),
      cancelAtPeriodEnd: false,
    });
  }
  if (planItem.plan === "professional") {
    await ensureProFreeXCredits(member.memberId).catch(() => false);
  }
  // Plan switch: new subscription is paid, disable the old one so the
  // member is never charged twice. Needs the old email token we stored.
  if (
    charge.switchFromSubscriptionCode &&
    charge.switchFromSubscriptionCode === member.paystackSubscriptionCode &&
    member.paystackEmailToken
  ) {
    await disablePaystackSubscription(
      charge.switchFromSubscriptionCode,
      member.paystackEmailToken,
    ).catch((error) =>
      console.error("[postbeam] Paystack switch: old subscription disable failed:",
        error instanceof Error ? error.message : "unknown"),
    );
  }
  console.info(`[postbeam] Paystack charge.success granted ${planItem.plan}/${planItem.period}${charge.intro ? " (intro)" : ""}`);
}

async function handleSubscriptionEvent(type: string, data: Json) {
  const sub = parsePaystackSubscription(data);
  const member = await findBillingMember({
    paystackSubscriptionCode: sub.subscriptionCode,
    paystackCustomerCode: sub.customerCode,
    email: sub.customerEmail,
  });
  if (!member) {
    console.warn(`[postbeam] Paystack ${type}: member_not_found`);
    return;
  }
  const item = paystackPlanByAmountInterval(
    sub.planAmountKobo ?? sub.amountKobo,
    sub.planInterval,
  );
  const grants = paystackStatusGrantsAccess(sub.status) && type !== "subscription.disable";

  if (type === "subscription.disable") {
    // Only downgrade when the disabled subscription is the member's
    // current one (a switch disables the old code after the new grant).
    if (sub.subscriptionCode && member.paystackSubscriptionCode &&
        sub.subscriptionCode !== member.paystackSubscriptionCode) return;
    await updateBillingState(member.memberId, {
      plan: "free",
      period: "monthly",
      subscriptionStatus: "canceled",
      subscriptionCancelledAt: new Date().toISOString(),
      cancelAtPeriodEnd: true,
      paystackSubscriptionCode: null,
      paystackEmailToken: null,
    });
    return;
  }

  // Plan switch: a new subscription code replacing a different live one
  // means the old must stop charging. Disable it with its stored token
  // before overwriting. (Intro deferred subs replace nothing.)
  if (
    type === "subscription.create" && sub.subscriptionCode &&
    member.paystackSubscriptionCode &&
    member.paystackSubscriptionCode !== sub.subscriptionCode &&
    member.paystackEmailToken &&
    member.subscriptionStatus === "active"
  ) {
    await disablePaystackSubscription(
      member.paystackSubscriptionCode,
      member.paystackEmailToken,
    ).catch((error) =>
      console.error("[postbeam] Paystack switch: old subscription disable failed:",
        error instanceof Error ? error.message : "unknown"),
    );
  }
  await updateBillingState(member.memberId, {
    plan: grants && item ? item.plan : undefined,
    period: grants && item ? item.period : undefined,
    billingProvider: "paystack",
    subscriptionCurrency: "NGN",
    paystackCustomerCode: sub.customerCode ?? undefined,
    paystackSubscriptionCode: sub.subscriptionCode ?? undefined,
    paystackEmailToken: sub.emailToken ?? undefined,
    paystackPlanCode: sub.planCode ?? undefined,
    subscriptionStatus: mapPaystackStatus(sub.status),
    subscriptionAmount: item?.usdAmount,
    subscriptionStartedAt: sub.createdAt ?? undefined,
    currentPeriodEnd: sub.nextPaymentDate ?? undefined,
    cancelAtPeriodEnd: type === "subscription.not_renew" ? true : undefined,
  });
  if (grants && item?.plan === "professional") {
    await ensureProFreeXCredits(member.memberId).catch(() => false);
  }
}

async function handleInvoiceFailed(data: Json) {
  const sub = parsePaystackSubscription(asObject(data.subscription));
  const customer = asObject(data.customer);
  const member = await findBillingMember({
    paystackSubscriptionCode: sub.subscriptionCode,
    paystackCustomerCode: asString(customer.customer_code),
    email: asString(customer.email),
  });
  if (!member) return;
  await recordBillingPayment({
    id: `paystack-invoice-failed-${asString(data.invoice_code) ?? Date.now()}`,
    memberId: member.memberId,
    subscriptionId: member.paystackSubscriptionCode,
    environment: currentPaystackEnvironment() === "live" ? "live" : "sandbox",
    kind: "invoice",
    status: "failed",
    amount: typeof data.amount === "number" ? data.amount / 100 : 0,
    currency: "NGN",
    plan: member.plan,
    period: member.period,
  }).catch(() => undefined);
  // Paystack does not retry failed subscription charges; access runs to
  // the period end, then subscription.disable downgrades. Mark past_due
  // so Billing can prompt a card update via the manage link.
  await updateBillingState(member.memberId, { subscriptionStatus: "past_due" });
}

export async function POST(request: NextRequest) {
  if (!paystackConfigured()) {
    console.error("[postbeam] Paystack webhook received but PAYSTACK_SECRET_KEY is not set.");
    return NextResponse.json({ error: "Paystack not configured" }, { status: 503 });
  }
  const rawBody = await request.text();
  const valid = verifyPaystackSignature({
    rawBody,
    legacySignature: request.headers.get("x-paystack-signature"),
    signatureHeader: request.headers.get("paystack-signature"),
    secretKey: paystackSecretForWebhook(),
    webhookSecret: paystackWebhookSecret(),
  });
  if (!valid) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let envelope: Json;
  try {
    envelope = asObject(JSON.parse(rawBody));
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const type = asString(envelope.event) ?? "";
  const data = asObject(envelope.data);
  // Idempotency: charge reference / subscription code + type + date.
  const eventKey =
    type === "charge.success" && asString(data.reference)
      ? `paystack-charge-${asString(data.reference)}`
      : `paystack-${type}-${asString(data.subscription_code) ?? asString(data.invoice_code) ?? asString(data.reference) ?? "unknown"}-${asString(data.next_payment_date) ?? asString(data.paid_at) ?? ""}`;
  try {
    if (await billingEventProcessed(eventKey)) {
      return NextResponse.json({ received: true, duplicate: true });
    }
    switch (type) {
      case "charge.success":
        await handleChargeSuccess(data);
        break;
      case "subscription.create":
      case "subscription.not_renew":
      case "subscription.disable":
        await handleSubscriptionEvent(type, data);
        break;
      case "invoice.payment_failed":
        await handleInvoiceFailed(data);
        break;
      default:
        // invoice.create/update, expiring cards: acknowledged.
        break;
    }
    await markBillingEventProcessed(eventKey, `paystack:${type}`);
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[postbeam] Paystack webhook processing failed:", type,
      error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
