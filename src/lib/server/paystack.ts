import { cacheBachsProduct, getCachedBachsProduct } from "./db";
import {
  PAYSTACK_INTRO,
  paystackEnvironment,
  paystackPlan,
  type BillingPeriodId,
  type PaidPlanId,
  type PaystackEnvironment,
} from "./paystackShared";

/**
 * Paystack Nigeria auto-renew client. Keys live only in Vercel env:
 * PAYSTACK_SECRET_KEY (sk_test_… while the business is in test mode,
 * sk_live_… after approval), PAYSTACK_PUBLIC_KEY (pk_…, not needed for
 * redirect checkout but kept ready), optional PAYSTACK_WEBHOOK_SECRET
 * (whsec_…) for the newer webhook signature. Never log key values.
 */

export class PaystackNotConfiguredError extends Error {}
export class PaystackApiError extends Error {}

function secretKey(): string {
  return (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
}

export function currentPaystackEnvironment(): PaystackEnvironment | null {
  return paystackEnvironment(secretKey());
}

export function paystackConfigured(): boolean {
  return currentPaystackEnvironment() !== null;
}

export function paystackPublicKeyConfigured(): boolean {
  return /^pk_(test|live)_/.test((process.env.PAYSTACK_PUBLIC_KEY ?? "").trim());
}

export function paystackWebhookSecret(): string | null {
  const v = (process.env.PAYSTACK_WEBHOOK_SECRET ?? "").trim();
  return v || null;
}

export function paystackSecretForWebhook(): string {
  return secretKey();
}

type Json = Record<string, unknown>;

async function paystackFetch(path: string, init?: RequestInit): Promise<Json> {
  const key = secretKey();
  if (!paystackEnvironment(key)) throw new PaystackNotConfiguredError("Paystack is not configured");
  const res = await fetch(`https://api.paystack.co${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok || body.status === false) {
    const message = typeof body.message === "string" ? body.message : `HTTP ${res.status}`;
    throw new PaystackApiError(message.slice(0, 300));
  }
  return body;
}

function dataOf(body: Json): Json {
  return body.data && typeof body.data === "object" && !Array.isArray(body.data)
    ? (body.data as Json) : {};
}

/**
 * Ensure the Paystack Plan for a Postbeam plan/period exists in the
 * current environment (test/live plans are separate), caching its
 * plan_code in billing_products. Created on first checkout — no manual
 * dashboard setup.
 */
export async function ensurePaystackPlanCode(
  plan: PaidPlanId,
  period: BillingPeriodId,
): Promise<string> {
  const env = currentPaystackEnvironment();
  if (!env) throw new PaystackNotConfiguredError("Paystack is not configured");
  const item = paystackPlan(plan, period);
  const cacheEnv = `paystack-${env}`;
  const cached = await getCachedBachsProduct(cacheEnv, item.sku).catch(() => null);
  if (cached) {
    // Verify it still exists in this environment; recreate if deleted.
    try {
      const check = await paystackFetch(`/plan/${encodeURIComponent(cached)}`);
      if (dataOf(check).plan_code === cached) return cached;
    } catch (error) {
      if (!(error instanceof PaystackApiError)) throw error;
    }
  }
  const created = await paystackFetch("/plan", {
    method: "POST",
    body: JSON.stringify({
      name: item.name,
      description: item.description,
      amount: item.amountKobo,
      interval: item.interval,
      currency: "NGN",
      send_invoices: true,
      send_sms: false,
    }),
  });
  const code = dataOf(created).plan_code;
  if (typeof code !== "string" || !code) {
    throw new PaystackApiError("Paystack did not return a plan code");
  }
  await cacheBachsProduct(cacheEnv, item.sku, code).catch(() => undefined);
  return code;
}

export interface PaystackCheckoutInput {
  plan: PaidPlanId;
  period: BillingPeriodId;
  memberId: string;
  email: string;
  siteUrl: string;
  /** Starter ₦1,600 first month (one-time, deferred ₦12,400 sub). */
  intro: boolean;
  switchFromSubscriptionCode?: string | null;
}

/**
 * Initialize a Paystack transaction and return the hosted checkout URL.
 * Normal plans carry the plan_code (charge today + auto-renew). The
 * intro is a plain ₦1,600 card transaction; the webhook then creates
 * the deferred ₦12,400 subscription from its authorization.
 * Card channel only: auto-renew needs a reusable card authorization.
 */
export async function createPaystackCheckout(
  input: PaystackCheckoutInput,
): Promise<{ checkoutUrl: string; reference: string }> {
  const item = paystackPlan(input.plan, input.period);
  const reference = `paystack-${input.intro ? "intro" : "plan"}-${input.memberId}-${input.plan}-${input.period}-${crypto.randomUUID()}`.slice(0, 100);
  const metadata = {
    kind: input.intro ? "paystack_intro" : "paystack_plan",
    member_id: input.memberId,
    plan: input.plan,
    period: input.period,
    sku: item.sku,
    provider: "paystack",
    ...(input.switchFromSubscriptionCode
      ? { switch_from: input.switchFromSubscriptionCode }
      : {}),
  };
  const body: Json = {
    email: input.email,
    amount: input.intro ? PAYSTACK_INTRO.amountKobo : item.amountKobo,
    currency: "NGN",
    reference,
    callback_url: `${input.siteUrl}/billing/success?provider=paystack`,
    channels: ["card"],
    metadata: JSON.stringify(metadata),
  };
  if (!input.intro) {
    body.plan = await ensurePaystackPlanCode(input.plan, input.period);
  }
  const res = await paystackFetch("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const url = dataOf(res).authorization_url;
  if (typeof url !== "string" || !url) {
    throw new PaystackApiError("Paystack did not return a checkout URL");
  }
  return { checkoutUrl: url, reference };
}

/**
 * Create the deferred ₦12,400/mo subscription after the ₦1,600 intro
 * payment, first debit one month out, on the intro card authorization.
 */
export async function createPaystackSubscription(input: {
  customerCode: string;
  authorizationCode: string;
  plan: PaidPlanId;
  period: BillingPeriodId;
  startDate: Date;
}): Promise<{ subscriptionCode: string | null; emailToken: string | null; nextPaymentDate: string | null; status: string | null }> {
  const planCode = await ensurePaystackPlanCode(input.plan, input.period);
  const res = await paystackFetch("/subscription", {
    method: "POST",
    body: JSON.stringify({
      customer: input.customerCode,
      plan: planCode,
      authorization: input.authorizationCode,
      start_date: input.startDate.toISOString(),
    }),
  });
  const data = dataOf(res);
  return {
    subscriptionCode: typeof data.subscription_code === "string" ? data.subscription_code : null,
    emailToken: typeof data.email_token === "string" ? data.email_token : null,
    nextPaymentDate: typeof data.next_payment_date === "string" ? data.next_payment_date : null,
    status: typeof data.status === "string" ? data.status : null,
  };
}

/** Cancel = disable: no further charge; access runs to period end. */
export async function disablePaystackSubscription(
  subscriptionCode: string,
  emailToken: string,
): Promise<void> {
  await paystackFetch("/subscription/disable", {
    method: "POST",
    body: JSON.stringify({ code: subscriptionCode, token: emailToken }),
  });
}

export async function enablePaystackSubscription(
  subscriptionCode: string,
  emailToken: string,
): Promise<void> {
  await paystackFetch("/subscription/enable", {
    method: "POST",
    body: JSON.stringify({ code: subscriptionCode, token: emailToken }),
  });
}

/** Hosted manage link (update card / cancel) for a subscription. */
export async function paystackManageLink(subscriptionCode: string): Promise<string | null> {
  const res = await paystackFetch(
    `/subscription/${encodeURIComponent(subscriptionCode)}/manage/link`,
  );
  const link = dataOf(res).link;
  return typeof link === "string" && link ? link : null;
}

/** Verify a transaction by reference (reconciliation; webhook is primary). */
export async function verifyPaystackTransaction(reference: string): Promise<Json> {
  const res = await paystackFetch(`/transaction/verify/${encodeURIComponent(reference)}`);
  return dataOf(res);
}
