import { parseBachsSubscription, type BachsSubscriptionDates } from "../subscriptionDates";
import {
  BACHS_CATALOG,
  bachsBaseUrl,
  bachsEnvironment,
  catalogItem,
  subscriptionGrantsAccess,
  type BachsEnvironment,
  type CatalogItem,
} from "./bachsShared";
import { cacheBachsProduct, getCachedBachsProduct } from "./db";

/**
 * Server-only Bachs API client. The secret key comes from the
 * BACHS_SECRET_KEY environment variable and is never sent to the browser
 * or written to logs. Environment (sandbox vs live) is derived from the
 * key prefix, so going live is only a key swap in Vercel.
 */

export class BachsNotConfiguredError extends Error {
  constructor() {
    super("Payments are not configured yet.");
    this.name = "BachsNotConfiguredError";
  }
}

export class BachsApiError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, message: string, code: string | null) {
    super(message);
    this.name = "BachsApiError";
    this.status = status;
    this.code = code;
  }
}

function cleanEnv(value: string | undefined): string {
  return value?.trim().replace(/^["']|["']$/g, "") ?? "";
}

export function bachsSecretKey(): string {
  return cleanEnv(process.env.BACHS_SECRET_KEY);
}

export function bachsWebhookSecret(): string {
  return cleanEnv(process.env.BACHS_WEBHOOK_SECRET);
}

export function bachsConfigured(): boolean {
  return bachsEnvironment(bachsSecretKey()) !== null;
}

export function currentBachsEnvironment(): BachsEnvironment | null {
  return bachsEnvironment(bachsSecretKey());
}

async function bachsRequest<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const key = bachsSecretKey();
  const env = bachsEnvironment(key);
  if (!env) throw new BachsNotConfiguredError();
  const response = await fetch(`${bachsBaseUrl(env)}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(method === "POST"
        ? { "Idempotency-Key": crypto.randomUUID() }
        : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  if (!response.ok) {
    const errorObj =
      data.error && typeof data.error === "object"
        ? (data.error as Record<string, unknown>)
        : data;
    const message =
      typeof errorObj.message === "string"
        ? errorObj.message
        : `Bachs request failed (${response.status}).`;
    const code = typeof errorObj.code === "string" ? errorObj.code : null;
    // Never log the key or request body — status/code/message only.
    console.error(
      `[postbeam] Bachs ${method} ${path} failed: ${response.status} ${code ?? ""} ${message}`.trim(),
    );
    throw new BachsApiError(response.status, message, code);
  }
  return data as T;
}

interface BachsProduct {
  id: string;
  name?: string;
  status?: string;
  metadata?: Record<string, unknown> | null;
  price?: { amount?: string; currency?: string } | null;
  billing_cycle?: { interval?: string; frequency?: number } | null;
}

const productCache = new Map<string, string>();

/**
 * Resolve a catalog SKU to a Bachs product id, creating the product once
 * if needed. Idempotent across restarts: DB cache first, then a metadata
 * lookup (postbeam_sku) in the Bachs catalog, then create.
 */
export async function ensureBachsProduct(sku: string): Promise<string> {
  const item = catalogItem(sku);
  if (!item) throw new Error(`Unknown Postbeam plan SKU: ${sku}`);
  const env = currentBachsEnvironment();
  if (!env) throw new BachsNotConfiguredError();
  const cacheKey = `${env}:${sku}`;
  const inMemory = productCache.get(cacheKey);
  if (inMemory) return inMemory;

  const cached = await getCachedBachsProduct(env, sku).catch(() => null);
  if (cached) {
    // A cached product could have been archived/deleted in Bachs;
    // checkout for it would fail on the hosted page. Verify, and
    // fall through to find/create a fresh one if it is gone.
    const usable = await bachsRequest<BachsProduct>(
      "GET",
      `/v1/products/${encodeURIComponent(cached)}`,
    ).then(
      (p) =>
        p.status !== "archived" &&
        (!p.price?.currency || p.price.currency === item.currency) &&
        (!p.price?.amount || Number(p.price.amount) === Number(item.amount)),
      (error) => !(error instanceof BachsApiError && (error.status === 404 || error.status === 410)),
    );
    if (usable) {
      productCache.set(cacheKey, cached);
      return cached;
    }
    console.warn(`[postbeam] cached Bachs product for ${sku} unusable; recreating`);
  }

  // Listing needs products:read; a write-only key gets a 403 here.
  // That is fine — fall through to create, and the DB cache above makes
  // sure it only happens once per environment.
  const existing = await findProductBySku(item).catch((error) => {
    if (error instanceof BachsApiError && (error.status === 401 || error.status === 403)) {
      return null;
    }
    throw error;
  });
  if (existing) {
    productCache.set(cacheKey, existing);
    await cacheBachsProduct(env, sku, existing).catch(() => undefined);
    return existing;
  }

  const created = await bachsRequest<BachsProduct>("POST", "/v1/products", {
    name: item.name,
    description: item.description,
    price: { price_type: "fixed", currency: item.currency, amount: item.amount },
    ...(item.interval === "one_time"
      ? {}
      : { billing_cycle: { interval: item.interval, frequency: 1 } }),
    metadata: {
      postbeam_sku: item.sku,
      postbeam_plan: item.plan,
      postbeam_period: item.period,
      postbeam_kind: item.kind,
      postbeam_currency: item.currency,
      ...(item.credits ? { postbeam_credits: String(item.credits) } : {}),
    },
  });
  if (!created.id) throw new Error("Bachs did not return a product id.");
  productCache.set(cacheKey, created.id);
  await cacheBachsProduct(env, sku, created.id).catch(() => undefined);
  return created.id;
}

async function findProductBySku(item: CatalogItem): Promise<string | null> {
  let cursor: string | null = null;
  for (let page = 0; page < 10; page++) {
    const query = new URLSearchParams({ limit: "100" });
    if (cursor) query.set("cursor", cursor);
    const data = await bachsRequest<{
      items?: BachsProduct[];
      pagination?: { next_cursor?: string | null; next?: string | null };
    }>("GET", `/v1/products?${query.toString()}`);
    for (const product of data.items ?? []) {
      if (
        product.status !== "archived" &&
        product.metadata?.postbeam_sku === item.sku
      ) {
        return product.id;
      }
    }
    cursor = data.pagination?.next_cursor ?? data.pagination?.next ?? null;
    if (!cursor) break;
  }
  return null;
}

export interface CreateCheckoutInput {
  sku: string;
  memberId: string;
  email: string;
  name: string;
  bachsCustomerId: string | null;
  plan: string;
  period: string;
  siteUrl: string;
  metadata?: Record<string, string>;
  /** Path under siteUrl for the success redirect (default /billing/success). */
  successPath?: string;
  /** Our unique reference; returned on checkout/collection webhooks. */
  reference?: string;
  /** Currency checkout opens in (must be priced on the product). */
  billingCurrency?: string;
  /** Restrict to exact Bachs payment-method corridors, e.g. NGN_CARD. */
  paymentMethodTypes?: string[];
}

export interface CheckoutSessionResult {
  checkoutId: string;
  checkoutUrl: string;
}

export async function createBachsCheckout(
  input: CreateCheckoutInput,
): Promise<CheckoutSessionResult> {
  const productId = await ensureBachsProduct(input.sku);
  // A stored customer id may be from the sandbox era (the owner was
  // exempt from the live-launch reset, so his sandbox customer id
  // survived). Sandbox and live data are isolated: handing Bachs a
  // customer_id that does not exist in the current environment can
  // create a session whose hosted page then crashes with
  // "Something went wrong". Verify it exists here; if not, fall back
  // to email so Bachs creates/matches the live customer.
  let customerId = input.bachsCustomerId;
  if (customerId) {
    const exists = await bachsRequest<Record<string, unknown>>(
      "GET",
      `/v1/customers/${encodeURIComponent(customerId)}`,
    ).then(
      () => true,
      (error) => {
        if (error instanceof BachsApiError && (error.status === 404 || error.status === 410)) return false;
        // Scope/other errors: don't block checkout on the check itself.
        return true;
      },
    );
    if (!exists) {
      console.warn("[postbeam] stored Bachs customer not found in current environment; using email for checkout");
      customerId = null;
    }
  }
  const body: Record<string, unknown> = {
    product_cart: [{ product_id: productId, quantity: 1 }],
    customer: customerId
      ? { customer_id: customerId }
      : { email: input.email, name: input.name || undefined },
    reference: (input.reference ?? `postbeam-${input.memberId}-${Date.now()}`).slice(0, 128),
    metadata: {
      member_id: input.memberId,
      plan: input.plan,
      period: input.period,
      sku: input.sku,
      ...(input.metadata ?? {}),
    },
  };
  if (input.billingCurrency) body.billing_currency = input.billingCurrency;
  if (input.paymentMethodTypes?.length) {
    body.payment_method_types = input.paymentMethodTypes;
  }
  // Bachs refuses localhost/private redirect URLs, even in sandbox.
  if (/^https:\/\//.test(input.siteUrl)) {
    body.success_url = `${input.siteUrl}${input.successPath ?? "/billing/success"}`;
    body.cancel_url = `${input.siteUrl}/billing/cancelled`;
  }
  const session = await bachsRequest<{
    checkout_id?: string;
    id?: string;
    checkout_url?: string;
  }>("POST", "/v1/checkout-sessions", body);
  if (!session.checkout_url) {
    throw new Error("Bachs did not return a checkout URL.");
  }
  return {
    checkoutId: session.checkout_id ?? session.id ?? "",
    checkoutUrl: session.checkout_url,
  };
}

/**
 * Move a subscription to another catalog product. proration "none" is
 * used for the intro→$8 and retention→$8 switches (no mid-cycle charge);
 * "invoice_now" for member-chosen plan changes.
 */
export async function switchBachsSubscriptionProduct(
  subscriptionId: string,
  sku: string,
  prorationBehavior: "none" | "invoice_now" | "next_cycle",
): Promise<Record<string, unknown>> {
  const productId = await ensureBachsProduct(sku);
  return bachsRequest<Record<string, unknown>>(
    "PATCH",
    `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    { product_id: productId, proration_behavior: prorationBehavior },
  );
}

export async function cancelBachsSubscription(
  subscriptionId: string,
  reason: string,
): Promise<Record<string, unknown>> {
  return bachsRequest<Record<string, unknown>>(
    "DELETE",
    `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    {
      cancel_at_period_end: true,
      reason: reason.slice(0, 255) || "Customer requested cancellation",
    },
  );
}

export { BACHS_CATALOG };

export interface BachsAdminSummary {
  environment: BachsEnvironment;
  /** Monthly-normalised recurring revenue from Bachs subscriptions (USD). */
  mrr: number;
  activeSubscriptions: number;
  /** Dashboard balance total (available+pending+reserve, USD) — matches Bachs. */
  balanceTotalUsd: number | null;
  balances: Array<{ currency: string; available: number; pending: number; reserve: number }>;
  /** Normalized subscriptions for Admin date backfill (real Bachs data). */
  subscriptions: BachsSubscriptionDates[];
}

function num(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : 0;
}

/**
 * Read MRR + balance straight from Bachs so Admin corresponds to the
 * Bachs dashboard. MRR is NOT the balance: yearly subs count amount/12,
 * monthly count full amount. Balance is money collected (net of fees/
 * refunds/payouts, split available/pending/reserve).
 * Throws on API/scope failure — caller falls back to DB mirror.
 */
export async function getBachsAdminSummary(): Promise<BachsAdminSummary> {
  const env = currentBachsEnvironment();
  if (!env) throw new BachsNotConfiguredError();
  const [balanceData, subs] = await Promise.all([
    bachsRequest<Record<string, unknown>>("GET", "/v1/balances").catch(() => null),
    (async () => {
      const all: Array<Record<string, unknown>> = [];
      for (let offset = 0; offset < 1000; offset += 100) {
        const data = await bachsRequest<{ items?: Array<Record<string, unknown>> }>(
          "GET", `/v1/subscriptions?limit=100&offset=${offset}`,
        );
        const items = data.items ?? [];
        all.push(...items);
        if (items.length < 100) break;
      }
      return all;
    })(),
  ]);
  let mrr = 0;
  let active = 0;
  for (const sub of subs) {
    if (!subscriptionGrantsAccess(String(sub.status ?? ""))) continue;
    active += 1;
    const amount = num(sub.amount);
    const cycle = (sub.billing_cycle ?? {}) as Record<string, unknown>;
    const freq = Math.max(1, num(cycle.frequency) || 1);
    mrr += cycle.interval === "year" ? amount / (12 * freq) : amount / freq;
  }
  const balancesRaw = Array.isArray(balanceData?.balances) ? balanceData.balances : [];
  return {
    environment: env,
    mrr: Math.round(mrr * 100) / 100,
    activeSubscriptions: active,
    balanceTotalUsd: balanceData ? num(balanceData.total_balance_usd) : null,
    subscriptions: subs.map((sub) => parseBachsSubscription(sub)),
    balances: balancesRaw.map((b) => {
      const r = b as Record<string, unknown>;
      return {
        currency: String(r.currency ?? "USD"),
        available: num(r.available_balance),
        pending: num(r.pending_balance),
        reserve: num(r.reserve_balance),
      };
    }),
  };
}

/** Retrieve a checkout session server-side (reconciliation when a webhook is delayed/missed). */
export async function getBachsCheckoutSession(checkoutId: string): Promise<Record<string, unknown>> {
  return bachsRequest<Record<string, unknown>>(
    "GET",
    `/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`,
  );
}
