import { NextRequest, NextResponse } from "next/server";
import {
  bachsWebhookSecret,
  currentBachsEnvironment,
  switchBachsSubscriptionProduct,
} from "@/lib/server/bachs";
import {
  catalogItem,
  extractAmount,
  normalizeBachsAmountUsd,
  parseCreditPurchaseEvent,
  parsePrepaidPlanEvent,
  subscriptionGrantsAccess,
  verifyBachsSignature,
} from "@/lib/server/bachsShared";
import { parseBachsSubscription } from "@/lib/subscriptionDates";
import {
  billingEventProcessed,
  findBillingMember,
  markBillingEventProcessed,
  recordBillingPayment,
  updateBillingState,
  grantPrepaidPlan,
  addPurchasedXCredits,
  ensureProFreeXCredits,
  type BillingState,
} from "@/lib/server/db";

/**
 * Bachs webhook endpoint. Register this URL in the Bachs Developer Portal
 * (Webhooks → Add destination) for: customer.subscription.created,
 * customer.subscription.updated, customer.subscription.deleted,
 * invoice.paid, invoice.payment_failed, checkout.completed,
 * collection.succeeded, collection.failed, refund.created, refund.paid.
 * Put the endpoint signing secret in BACHS_WEBHOOK_SECRET (Vercel env).
 *
 * Access is granted here, never from the success redirect.
 */

type Json = Record<string, unknown>;

function asObject(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function customerIdOf(data: Json): string | null {
  const customer = asObject(data.customer);
  return (
    asString(data.customer_id) ??
    asString(customer.id) ??
    asString(customer.customer_id)
  );
}

function customerEmailOf(data: Json): string | null {
  const customer = asObject(data.customer);
  const details = asObject(data.customer_details);
  return asString(customer.email) ?? asString(details.email) ?? asString(data.email) ?? asString(asObject(data.charge).customer_email);
}

function subscriptionIdOf(data: Json): string | null {
  const subscription = asObject(data.subscription);
  return (
    asString(data.subscription_id) ??
    asString(subscription.id) ??
    (typeof data.id === "string" && data.id.startsWith("sub_") ? data.id : null)
  );
}

function skuOf(data: Json): string | null {
  const metadata = asObject(data.metadata);
  const fromMetadata = asString(metadata.sku);
  if (fromMetadata && catalogItem(fromMetadata)) return fromMetadata;
  const product = asObject(data.product);
  const productMetadata = asObject(product.metadata);
  const fromProduct = asString(productMetadata.postbeam_sku);
  if (fromProduct && catalogItem(fromProduct)) return fromProduct;
  const items = Array.isArray(data.items) ? data.items : [];
  for (const raw of items) {
    const item = asObject(raw);
    const itemProduct = asObject(item.product);
    const sku = asString(asObject(itemProduct.metadata).postbeam_sku);
    if (sku && catalogItem(sku)) return sku;
  }
  return null;
}

async function memberFor(data: Json): Promise<BillingState | null> {
  const metadata = asObject(data.metadata);
  return findBillingMember({
    memberId: asString(metadata.member_id),
    subscriptionId: subscriptionIdOf(data),
    customerId: customerIdOf(data),
    email: customerEmailOf(data),
  });
}

async function handleSubscriptionEvent(data: Json, deleted: boolean) {
  const member = await memberFor(data);
  if (!member) return;
  const metadata = asObject(data.metadata);
  const sku = skuOf(data);
  const item = sku ? catalogItem(sku) : null;
  if (item?.kind === "credits" || item?.kind === "prepaid") return; // one-time, never a subscription
  const plan =
    asString(metadata.plan) ?? item?.plan ?? member.plan;
  const period =
    asString(metadata.period) ?? item?.period ?? member.period;
  const status = deleted
    ? "canceled"
    : (asString(data.status) ?? member.subscriptionStatus ?? "active");
  const grants = !deleted && subscriptionGrantsAccess(status);
  // Catalog price is canonical USD; a reported settlement amount may be
  // local currency and must not be stored as dollars.
  const reported = extractAmount(data);
  const amount = item ? Number(item.amount)
    : reported == null ? null
    : normalizeBachsAmountUsd({ amount: reported, currency: asString(data.currency) });

  const dates = parseBachsSubscription(data);
  await updateBillingState(member.memberId, {
    plan: grants ? plan : "free",
    period: grants ? period : "monthly",
    bachsCustomerId: customerIdOf(data) ?? undefined,
    bachsSubscriptionId: deleted
      ? null
      : (subscriptionIdOf(data) ?? undefined),
    subscriptionStatus: status,
    subscriptionAmount: amount ?? undefined,
    currentPeriodEnd: dates.currentPeriodEnd ?? undefined,
    subscriptionStartedAt: dates.startedAt ?? undefined,
    currentPeriodStart: dates.currentPeriodStart ?? undefined,
    subscriptionCancelledAt: dates.cancelledAt ?? undefined,
    cancelAtPeriodEnd: deleted ? true : dates.cancelAtPeriodEnd,
    introUsed: item?.kind === "intro" ? true : undefined,
  });

  if (grants && plan === "professional") {
    await ensureProFreeXCredits(member.memberId).catch(() => false);
  }
  // $1 first month: immediately move the subscription onto the regular
  // $8 Starter product with no proration, so the first renewal bills $8
  // and nothing extra is charged or credited mid-cycle.
  if (grants && item?.kind === "intro" && subscriptionIdOf(data)) {
    await switchBachsSubscriptionProduct(
      subscriptionIdOf(data) as string,
      "basic-monthly",
      "none",
    );
    await updateBillingState(member.memberId, { subscriptionAmount: 8 });
  }
}

async function handleInvoicePaid(data: Json) {
  const member = await memberFor(data);
  const amount = normalizeBachsAmountUsd({
    amount: extractAmount(data) ?? 0, currency: asString(data.currency), kind: "invoice",
  });
  const environment = currentBachsEnvironment() ?? "sandbox";
  const metadata = asObject(data.metadata);
  await recordBillingPayment({
    id: asString(data.id) ?? `invoice-${subscriptionIdOf(data) ?? "unknown"}-${amount}`,
    memberId: member?.memberId ?? null,
    subscriptionId: subscriptionIdOf(data),
    environment,
    kind: "invoice",
    status: "paid",
    amount, currency: "USD",
    plan: asString(metadata.plan) ?? member?.plan ?? null,
    period: asString(metadata.period) ?? member?.period ?? null,
    paidAt:
      asString(data.paid_at) ??
      asString(data.created_at) ??
      null,
  });
  if (!member) return;

  // Retention month just billed at $4.80: switch back to regular $8
  // Starter (no proration) so the following renewal is full price.
  if (
    member.retentionState === "applied" &&
    Math.abs(amount - 4.8) < 0.005 &&
    (subscriptionIdOf(data) ?? member.bachsSubscriptionId)
  ) {
    await switchBachsSubscriptionProduct(
      (subscriptionIdOf(data) ?? member.bachsSubscriptionId) as string,
      "basic-monthly",
      "none",
    );
    await updateBillingState(member.memberId, {
      retentionState: "used",
      subscriptionAmount: 8,
    });
  }
}

async function handleInvoiceFailed(data: Json) {
  const member = await memberFor(data);
  const amount = extractAmount(data) ?? 0;
  await recordBillingPayment({
    id: `${asString(data.id) ?? "invoice"}-failed-${Date.now()}`,
    memberId: member?.memberId ?? null,
    subscriptionId: subscriptionIdOf(data),
    environment: currentBachsEnvironment() ?? "sandbox",
    kind: "invoice",
    status: "failed",
    amount,
    currency: asString(data.currency) ?? "USD",
    plan: member?.plan ?? null,
    period: member?.period ?? null,
  });
  // Access continues while Bachs retries (past_due); the subscription
  // events downgrade the member if recovery is exhausted.
  if (member) {
    await updateBillingState(member.memberId, {
      subscriptionStatus: "past_due",
    });
  }
}

async function handleCheckoutCompleted(type: string, data: Json) {
  const prepaid = parsePrepaidPlanEvent(type, data);
  if (prepaid.isPrepaidPlan) {
    if (!prepaid.paid || !prepaid.plan || !prepaid.reference) {
      console.warn(`[postbeam] Bachs NGN plan event not granted: ${type} ${prepaid.reason}`);
      return;
    }
    const member = await findBillingMember({
      memberId: prepaid.memberId,
      customerId: customerIdOf(data),
      email: customerEmailOf(data),
    });
    if (!member) {
      console.warn(`[postbeam] Bachs NGN plan event not granted: ${type} member_not_found`);
      return;
    }
    const until = await grantPrepaidPlan({
      memberId: member.memberId,
      plan: prepaid.plan,
      period: prepaid.period,
      accessDays: prepaid.accessDays,
      reference: prepaid.reference,
      amountUsd: prepaid.amountUsd ?? 0,
      environment: currentBachsEnvironment() ?? "sandbox",
      intro: prepaid.intro,
      bachsCustomerId: customerIdOf(data),
    });
    console.info(`[postbeam] Bachs NGN plan event ${type}: ${until ? `granted until ${until}` : "already_granted"} ${prepaid.plan}/${prepaid.period}`);
    if (prepaid.plan === "professional") {
      await ensureProFreeXCredits(member.memberId).catch(() => false);
    }
    return;
  }
  const parsed = parseCreditPurchaseEvent(type, data);
  if (parsed.isCreditPurchase) {
    if (!parsed.paid || !parsed.credits || !parsed.reference) {
      console.warn(`[postbeam] Bachs credit event not granted: ${type} ${parsed.reason}`);
      return;
    }
    const member = await findBillingMember({
      memberId: parsed.memberId,
      customerId: customerIdOf(data),
      email: customerEmailOf(data),
    });
    if (!member) {
      console.warn(`[postbeam] Bachs credit event not granted: ${type} member_not_found`);
      return;
    }
    const granted = await addPurchasedXCredits(
      member.memberId, parsed.credits, parsed.reference,
      parsed.credits / 10, // canonical pack USD price, never settlement amount
    );
    console.info(`[postbeam] Bachs credit event ${type}: ${granted ? "granted" : "already_granted"} ${parsed.credits} credits`);
    await recordBillingPayment({
      id: `x-credits-${parsed.reference}`,
      memberId: member.memberId, subscriptionId: null,
      environment: currentBachsEnvironment() ?? "sandbox",
      kind: "x_credits", status: "paid",
      amount: parsed.credits / 10, currency: "USD",
      plan: "professional", period: null,
    }).catch(() => undefined);
    return;
  }
  if (!parsed.paid) return;
  const member = await memberFor(data);
  if (!member) return;
  const metadata = asObject(data.metadata);
  const plan = asString(metadata.plan);
  if (!plan) return;
  await updateBillingState(member.memberId, {
    plan,
    period: asString(metadata.period) ?? "monthly",
    bachsCustomerId: customerIdOf(data) ?? undefined,
    subscriptionStatus: member.subscriptionStatus ?? "active",
    introUsed: asString(metadata.sku) === "basic-intro-monthly" ? true : undefined,
  });
}

async function handleRefund(data: Json) {
  const member = await memberFor(data);
  const amount = extractAmount(data) ?? 0;
  await recordBillingPayment({
    id: asString(data.id) ?? `refund-${Date.now()}`,
    memberId: member?.memberId ?? null,
    subscriptionId: subscriptionIdOf(data),
    environment: currentBachsEnvironment() ?? "sandbox",
    kind: "refund",
    status: "refund",
    amount: Math.abs(amount),
    currency: asString(data.currency) ?? "USD",
    plan: member?.plan ?? null,
    period: member?.period ?? null,
  });
}

export async function POST(request: NextRequest) {
  const secret = bachsWebhookSecret();
  if (!secret) {
    // Retryable: deliveries succeed once BACHS_WEBHOOK_SECRET is set.
    console.error("[postbeam] Bachs webhook received but BACHS_WEBHOOK_SECRET is not set.");
    return NextResponse.json({ error: "Webhook secret not configured" }, { status: 503 });
  }
  const rawBody = await request.text();
  const valid = verifyBachsSignature({
    rawBody,
    signatureV2: request.headers.get("x-bachs-signature-v2"),
    signature: request.headers.get("x-bachs-signature"),
    timestamp: request.headers.get("x-bachs-timestamp"),
    secret,
  });
  if (!valid) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let envelope: Json;
  try {
    envelope = asObject(JSON.parse(rawBody));
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const eventId = asString(envelope.id);
  const type = asString(envelope.type) ?? "";
  const rawData = asObject(envelope.data);
  const data = { ...asObject(rawData.object), ...rawData };

  try {
    if (eventId && (await billingEventProcessed(eventId))) {
      return NextResponse.json({ received: true, duplicate: true });
    }
    switch (type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
        await handleSubscriptionEvent(data, false);
        break;
      case "customer.subscription.deleted":
        await handleSubscriptionEvent(data, true);
        break;
      case "invoice.paid":
        await handleInvoicePaid(data);
        break;
      case "invoice.payment_failed":
        await handleInvoiceFailed(data);
        break;
      case "checkout.completed":
      case "collection.succeeded":
        await handleCheckoutCompleted(type, data);
        break;
      case "refund.created":
      case "refund.paid":
        await handleRefund(data);
        break;
      default:
        // collection.* and anything else: acknowledged, no state change.
        // Subscription + invoice events drive access and payment history.
        break;
    }
    if (eventId) await markBillingEventProcessed(eventId, type);
    return NextResponse.json({ received: true });
  } catch (error) {
    // 5xx so Bachs retries; the event is only marked processed on success.
    console.error(
      "[postbeam] Bachs webhook processing failed:",
      type,
      error instanceof Error ? error.message : "unknown",
    );
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
