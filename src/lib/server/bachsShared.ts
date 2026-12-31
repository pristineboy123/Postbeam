import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Pure Bachs helpers with no database or framework imports, so they can be
 * unit-tested directly (scripts/test-bachs.mjs).
 *
 * Bachs notes that shaped this design (docs.bachs.io, checked 2026-12-22):
 * - Subscriptions are created by completing checkout for a recurring
 *   product; there is no create-subscription endpoint.
 * - Subscriptions bill USD cards only today (docs.bachs.io payment-method
 *   support + support article "Are naira (NGN) subscriptions supported?",
 *   checked 2026-12-31): NGN card / bank transfer / OPay work for
 *   ONE-TIME payments only, and a recurring NGN product is refused
 *   (NGN_SUBSCRIPTIONS_NOT_AVAILABLE). Nigeria therefore buys a one-time
 *   NGN "plan pass" at the exact displayed naira price; it grants the
 *   plan for a fixed period and the member pays again to renew — Bachs
 *   does not auto-renew it. Other regions keep USD subscriptions.
 * - Discounts/promo codes do NOT work on subscription checkouts yet
 *   (SUBSCRIPTION_DISCOUNTS_NOT_SUPPORTED). The $1 first month and the 40%
 *   retention month are therefore modelled as their own recurring
 *   products; the webhook switches the subscription to the regular $8
 *   Starter product with proration_behavior "none" so the next renewal
 *   bills $8 with no mid-cycle charge or credit.
 */

export type BachsEnvironment = "sandbox" | "live";

export function bachsEnvironment(
  secretKey: string | undefined | null,
): BachsEnvironment | null {
  const key = secretKey?.trim() ?? "";
  if (key.startsWith("sk_sandbox_")) return "sandbox";
  if (key.startsWith("sk_live_")) return "live";
  return null;
}

export function bachsBaseUrl(env: BachsEnvironment): string {
  return env === "sandbox"
    ? "https://sandbox-api.bachs.io"
    : "https://api.bachs.io";
}

export type PaidPlanId = "basic" | "creator" | "professional";
export type BillingPeriodId = "monthly" | "yearly";

export interface CatalogItem {
  sku: string;
  name: string;
  description: string;
  /** Amount in `currency` as a decimal string, as the Bachs API expects. */
  amount: string;
  currency: string;
  /** Canonical USD value (history/MRR), for NGN items too. */
  usdAmount: string;
  interval: "month" | "year" | "one_time";
  plan: PaidPlanId;
  period: BillingPeriodId;
  kind: "standard" | "intro" | "retention" | "credits" | "prepaid";
  credits?: number;
  /** NGN plan pass: days of access one payment grants. */
  accessDays?: number;
}

export const BACHS_CATALOG: CatalogItem[] = [
  {
    sku: "basic-intro-monthly",
    name: "Postbeam Starter — first month",
    description:
      "Starter plan first-month offer: YouTube + TikTok posting. Renews at $8/month after the first month.",
    amount: "1.00",
    currency: "USD",
    usdAmount: "1.00",
    interval: "month",
    plan: "basic",
    period: "monthly",
    kind: "intro",
  },
  {
    sku: "basic-retention-monthly",
    name: "Postbeam Starter — retention month",
    description:
      "Starter plan with 40% off for one month. Renews at $8/month after that month.",
    amount: "4.80",
    currency: "USD",
    usdAmount: "4.80",
    interval: "month",
    plan: "basic",
    period: "monthly",
    kind: "retention",
  },
  {
    sku: "basic-monthly",
    name: "Postbeam Starter (monthly)",
    description: "YouTube + TikTok posting, 100 scheduled posts/month.",
    amount: "8.00",
    currency: "USD",
    usdAmount: "8.00",
    interval: "month",
    plan: "basic",
    period: "monthly",
    kind: "standard",
  },
  {
    sku: "basic-yearly",
    name: "Postbeam Starter (yearly)",
    description:
      "YouTube + TikTok posting, 100 scheduled posts/month. Billed yearly (40% off).",
    amount: "57.60",
    currency: "USD",
    usdAmount: "57.60",
    interval: "year",
    plan: "basic",
    period: "yearly",
    kind: "standard",
  },
  {
    sku: "creator-monthly",
    name: "Postbeam Creator (monthly)",
    description:
      "All 4 video platforms, unlimited scheduled posts and connected accounts.",
    amount: "21.00",
    currency: "USD",
    usdAmount: "21.00",
    interval: "month",
    plan: "creator",
    period: "monthly",
    kind: "standard",
  },
  {
    sku: "creator-yearly",
    name: "Postbeam Creator (yearly)",
    description:
      "All 4 video platforms, unlimited scheduled posts and connected accounts. Billed yearly (40% off).",
    amount: "151.20",
    currency: "USD",
    usdAmount: "151.20",
    interval: "year",
    plan: "creator",
    period: "yearly",
    kind: "standard",
  },
  {
    sku: "professional-monthly",
    name: "Postbeam Pro (monthly)",
    description:
      "All 4 video platforms plus pro features: team seats, advanced analytics, weekly report.",
    amount: "50.00",
    currency: "USD",
    usdAmount: "50.00",
    interval: "month",
    plan: "professional",
    period: "monthly",
    kind: "standard",
  },
  {
    sku: "professional-yearly",
    name: "Postbeam Pro (yearly)",
    description:
      "All 4 video platforms plus pro features. Billed yearly (40% off).",
    amount: "360.00",
    currency: "USD",
    usdAmount: "360.00",
    interval: "year",
    plan: "professional",
    period: "yearly",
    kind: "standard",
  },
];

for (const pack of [
  { credits: 100, amount: "10.00" },
  { credits: 200, amount: "20.00" },
  { credits: 500, amount: "50.00" },
]) {
  BACHS_CATALOG.push({
    sku: `x-credits-${pack.credits}`,
    name: `Postbeam X credits — ${pack.credits} credits`,
    description: `${pack.credits} X posting credits for Postbeam Pro (5 credits per X post). One-time purchase, no subscription.`,
    amount: pack.amount,
    currency: "USD",
    usdAmount: pack.amount,
    interval: "one_time",
    plan: "professional",
    period: "monthly",
    kind: "credits",
    credits: pack.credits,
  });
}

/**
 * Regional one-time prices for every currency Bachs can price/collect
 * (docs.bachs.io supported currencies + payment-method support, checked
 * 2026-12-31): NGN card/bank transfer/OPay, GBP/EUR/CAD/AUD card, and
 * mobile money in GHS/KES/TZS/UGX/RWF/MWK/ZMW/XAF/XOF. ZAR and INR are
 * NOT collected by Bachs, so they fall back to USD checkout.
 * Amounts are exactly the pricing-card display (USD x rate, zero-decimal
 * currencies rounded to the nearest 100 — same as formatUsdInCurrency),
 * e.g. Starter first month NGN 1,600 then NGN 12,400/month. Products are
 * created automatically via the Bachs API on first checkout per currency
 * (ensureBachsProduct) — no manual dashboard setup.
 * Keep rates in sync with src/lib/currencyRates.ts.
 */
export const REGIONAL_CURRENCIES: Record<
  string,
  { rate: number; decimals: number; methods: string[] }
> = {
  NGN: { rate: 1550, decimals: 0, methods: ["NGN_CARD", "NGN_BANK_TRANSFER", "NGN_OPAY"] },
  GBP: { rate: 0.79, decimals: 2, methods: ["USD_CARD"] },
  EUR: { rate: 0.92, decimals: 2, methods: ["USD_CARD"] },
  CAD: { rate: 1.36, decimals: 2, methods: ["USD_CARD"] },
  AUD: { rate: 1.52, decimals: 2, methods: ["USD_CARD"] },
  GHS: { rate: 15.5, decimals: 2, methods: ["MOMO_GHS"] },
  KES: { rate: 129, decimals: 0, methods: ["MOMO_KES"] },
  TZS: { rate: 2500, decimals: 0, methods: ["MOMO_TZS"] },
  UGX: { rate: 3700, decimals: 0, methods: ["MOMO_UGX"] },
  RWF: { rate: 1450, decimals: 0, methods: ["MOMO_RWF"] },
  MWK: { rate: 1730, decimals: 0, methods: ["MOMO_MWK"] },
  ZMW: { rate: 25, decimals: 2, methods: ["MOMO_ZMW"] },
  XAF: { rate: 600, decimals: 0, methods: ["MOMO_XAF"] },
  XOF: { rate: 600, decimals: 0, methods: ["MOMO_XOF"] },
};

export function isRegionalCurrency(code: string | null | undefined): boolean {
  return Boolean(REGIONAL_CURRENCIES[String(code ?? "").toUpperCase()]);
}

export function paymentMethodTypesFor(code: string): string[] {
  return REGIONAL_CURRENCIES[code.toUpperCase()]?.methods ?? ["USD_CARD"];
}

export function regionalSku(usdSku: string, code: string): string {
  return `${usdSku}-${code.toLowerCase()}`;
}

export function ngnSku(usdSku: string): string {
  return regionalSku(usdSku, "NGN");
}

/** Exact displayed regional amount for a USD price, as a decimal string. */
export function regionalAmount(usdAmount: string, code: string): string {
  const cfg = REGIONAL_CURRENCIES[code.toUpperCase()];
  if (!cfg) return usdAmount;
  const value = Number(usdAmount) * cfg.rate;
  const rounded =
    cfg.decimals === 0
      ? Math.round(value / 100) * 100
      : Math.round(value * 100) / 100;
  return rounded.toFixed(2);
}

for (const base of [...BACHS_CATALOG]) {
  if (base.kind === "retention") continue; // USD-subscription only
  for (const code of Object.keys(REGIONAL_CURRENCIES)) {
    const isCredits = base.kind === "credits";
    BACHS_CATALOG.push({
      sku: regionalSku(base.sku, code),
      name: base.name,
      description: isCredits
        ? base.description
        : `${base.description} One-time ${code} payment for ${base.period === "yearly" ? "one year" : "one month"} of access — pay again to renew, no auto-renewal.`,
      amount: regionalAmount(base.usdAmount, code),
      currency: code,
      usdAmount: base.usdAmount,
      interval: "one_time",
      plan: base.plan,
      period: base.period,
      kind: isCredits ? "credits" : "prepaid",
      credits: base.credits,
      accessDays: isCredits ? undefined : base.period === "yearly" ? 365 : 30,
    });
  }
}

export function catalogItem(sku: string): CatalogItem | null {
  return BACHS_CATALOG.find((item) => item.sku === sku) ?? null;
}

export function standardSku(plan: PaidPlanId, period: BillingPeriodId): string {
  return `${plan}-${period}`;
}

/** Subscription statuses that keep paid access (past_due = Bachs retrying). */
export function subscriptionGrantsAccess(status: string): boolean {
  return status === "active" || status === "trialing" || status === "past_due";
}

export interface WebhookSignatureInput {
  /** Raw request body, exactly as received. */
  rawBody: string;
  /** X-Bachs-Signature-V2 header: t=<unix>,v1=<hex>[,v1=<hex>...] */
  signatureV2?: string | null;
  /** Legacy X-Bachs-Signature header (hex digest). */
  signature?: string | null;
  /** X-Bachs-Timestamp header (unix seconds). */
  timestamp?: string | null;
  secret: string;
  /** Reject deliveries older/newer than this many seconds. Default 300. */
  toleranceSeconds?: number;
  nowSeconds?: number;
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a.trim().toLowerCase(), "utf8");
  const bb = Buffer.from(b.trim().toLowerCase(), "utf8");
  if (ba.length !== bb.length || ba.length === 0) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * Verify a Bachs webhook delivery. The signed message is
 * "{timestamp}.{raw_body}", HMAC-SHA256 hex with the endpoint signing
 * secret. Prefers the V2 header and accepts any matching v1= value so
 * secret rotation keeps working.
 */
export function verifyBachsSignature(input: WebhookSignatureInput): boolean {
  const secret = input.secret?.trim() ?? "";
  if (!secret) return false;
  const tolerance = input.toleranceSeconds ?? 300;
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);

  let timestamp = "";
  const candidates: string[] = [];

  if (input.signatureV2) {
    for (const part of input.signatureV2.split(",")) {
      const eq = part.indexOf("=");
      if (eq === -1) continue;
      const name = part.slice(0, eq).trim();
      const value = part.slice(eq + 1).trim();
      if (name === "t") timestamp = value;
      else if (name === "v1" && value) candidates.push(value);
    }
  }
  if (!timestamp && input.timestamp) timestamp = input.timestamp.trim();
  if (candidates.length === 0 && input.signature) {
    candidates.push(input.signature.trim());
  }
  if (!timestamp || candidates.length === 0) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > tolerance) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${input.rawBody}`, "utf8")
    .digest("hex");
  return candidates.some((candidate) => safeEqualHex(candidate, expected));
}

/** Amount fields Bachs uses across invoice/payment objects. */
export function extractAmount(data: Record<string, unknown>): number | null {
  for (const field of ["amount_paid", "amount", "total", "amount_due"]) {
    const value = data[field];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

/** Credit packs by USD amount, for events that carry amount but no metadata. */
export function creditsForAmountUsd(amount: number | null): number | null {
  if (amount == null) return null;
  for (const item of BACHS_CATALOG) {
    if (item.kind === "credits" && item.currency === "USD" && Math.abs(Number(item.amount) - amount) < 0.005) {
      return item.credits ?? null;
    }
  }
  return null;
}

export interface CreditPurchaseEvent {
  /** True when Bachs says money was actually collected. */
  paid: boolean;
  /** True when this event is about an X-credit pack purchase. */
  isCreditPurchase: boolean;
  credits: number | null;
  /** Stable idempotency reference for the ledger grant. */
  reference: string | null;
  memberId: string | null;
  /** Safe diagnostic code for server logs (no PII/secrets). */
  reason: string;
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/**
 * Parse a Bachs checkout/collection event for an X-credit purchase.
 * Bachs shapes (docs.bachs.io, checked 2026-12-28):
 * - checkout.completed: data.status="completed", data.payment_status="paid"
 *   (or "no_payment_required"), data.metadata = checkout metadata,
 *   data.reference = our reference, data.checkout_id.
 * - collection.succeeded: data.status="SUCCEEDED"|"ACCEPTED"|"OVERPAID",
 *   data.checkout_id, data.reference, data.metadata = charge metadata
 *   (may NOT carry checkout metadata), data.products[] for one-time carts.
 * Older/alt shapes used payment_status/status "succeeded" — accept all.
 */
export function parseCreditPurchaseEvent(
  type: string,
  rawData: Record<string, unknown>,
): CreditPurchaseEvent {
  // Some envelopes nest the object under data.object / data.checkout.
  const data = { ...obj(rawData.checkout), ...obj(rawData.object), ...rawData };
  const metadata = { ...obj(obj(rawData.checkout).metadata), ...obj(data.metadata) };
  const chargeMetadata = obj(obj(data.charge).metadata);
  const meta = { ...chargeMetadata, ...metadata };

  const paymentStatus = (str(data.payment_status) ?? "").toLowerCase();
  const status = (str(data.status) ?? "").toLowerCase();
  const paid =
    paymentStatus === "paid" ||
    paymentStatus === "succeeded" ||
    status === "succeeded" ||
    status === "accepted" ||
    status === "overpaid";

  const reference = str(data.reference);
  const creditReference = str(meta.credit_reference) ?? (reference?.startsWith("x-credit-purchase-") ? reference : null);
  const skuItem = catalogItem(str(meta.sku) ?? "");
  const refCredits = creditReference?.match(/^x-credit-purchase-(\d+)-/)?.[1];
  const metaCredits = Number(meta.credits ?? 0);
  const credits =
    (skuItem?.kind === "credits" ? skuItem.credits ?? null : null) ??
    (metaCredits > 0 ? metaCredits : null) ??
    (refCredits ? Number(refCredits) : null) ??
    creditsForAmountUsd(extractAmount(data));

  const isCreditPurchase =
    str(meta.kind) === "x_credits" ||
    skuItem?.kind === "credits" ||
    Boolean(creditReference);

  const checkoutId = str(data.checkout_id) ?? str(data.checkout_session_id);
  const grantReference =
    creditReference ??
    (checkoutId ? `bachs-checkout-${checkoutId}` : null) ??
    (reference ? `bachs-checkout-${reference}` : null) ??
    (str(data.id) ? `bachs-checkout-${str(data.id)}` : null);

  return {
    paid,
    isCreditPurchase,
    credits: credits && [100, 200, 500].includes(credits) ? credits : null,
    reference: grantReference,
    memberId: str(meta.member_id),
    reason: !isCreditPurchase
      ? "not_credit_purchase"
      : !paid
        ? `not_paid:${paymentStatus || status || "unknown"}`
        : !credits
          ? "credits_unknown"
          : "ok",
  };
}

/**
 * Canonical USD amount for a Bachs-reported payment.
 * - X-credit packs: always the pack USD price (100/$10, 200/$20, 500/$50),
 *   whatever settlement amount/currency Bachs reported.
 * - Known non-USD currency: convert back to USD at the display rate.
 * - Labelled USD but far above every Postbeam price (max $360 yearly Pro):
 *   a local-currency (NGN) settlement figure mislabelled as USD — convert
 *   from NGN rather than storing e.g. 30447.50 as dollars.
 */
// Keep in sync with src/lib/currencyRates.ts (duplicated so this module
// stays import-free for direct Node unit tests).
const DISPLAY_RATES: Record<string, number> = {
  USD: 1, NGN: 1550, GBP: 0.79, EUR: 0.92, GHS: 15.5, KES: 129,
  ZAR: 18.2, INR: 84, CAD: 1.36, AUD: 1.52, TZS: 2500, UGX: 3700,
  RWF: 1450, MWK: 1730, ZMW: 25, XAF: 600, XOF: 600,
};

export function normalizeBachsAmountUsd(input: {
  amount: number;
  currency?: string | null;
  kind?: string | null;
  reference?: string | null;
  credits?: number | null;
}): number {
  const refCredits = Number(String(input.reference ?? "").match(/x-credit-purchase-(\d+)-/)?.[1] ?? 0) || null;
  const credits = input.credits ?? refCredits;
  const packItem = credits ? BACHS_CATALOG.find((i) => i.kind === "credits" && i.currency === "USD" && i.credits === credits) : undefined;
  if (packItem) return Number(packItem.usdAmount);
  const code = String(input.currency ?? "USD").toUpperCase();
  if (input.kind === "x_credits") {
    const converted = code !== "USD" ? input.amount / (DISPLAY_RATES[code] ?? 1)
      : input.amount > 1000 ? input.amount / DISPLAY_RATES.NGN : input.amount;
    const pack = [10, 20, 50].find((price) => Math.abs(converted - price) / price < 0.15);
    return pack ?? converted;
  }
  if (code !== "USD") return input.amount / (DISPLAY_RATES[code] ?? 1);
  if (input.amount > 1000) return input.amount / DISPLAY_RATES.NGN;
  return input.amount;
}

export interface PrepaidPlanEvent {
  paid: boolean;
  isPrepaidPlan: boolean;
  plan: PaidPlanId | null;
  period: BillingPeriodId;
  accessDays: number;
  amountUsd: number | null;
  intro: boolean;
  memberId: string | null;
  /** Stable idempotency reference for the grant. */
  reference: string | null;
  reason: string;
}

/**
 * Parse a Bachs checkout/collection event for a Nigeria NGN plan pass.
 * collection.succeeded may not carry checkout metadata, so the reference
 * we set at checkout (ngn-plan-<memberId>-<plan>-<period>-<uuid>) is the
 * fallback source of plan/period/member.
 */
export function parsePrepaidPlanEvent(
  type: string,
  rawData: Record<string, unknown>,
): PrepaidPlanEvent {
  const data = { ...obj(rawData.checkout), ...obj(rawData.object), ...rawData };
  const metadata = { ...obj(obj(rawData.checkout).metadata), ...obj(data.metadata) };
  const meta = { ...obj(obj(data.charge).metadata), ...metadata };
  const paymentStatus = (str(data.payment_status) ?? "").toLowerCase();
  const status = (str(data.status) ?? "").toLowerCase();
  const paid =
    paymentStatus === "paid" || paymentStatus === "succeeded" ||
    status === "succeeded" || status === "accepted" || status === "overpaid" ||
    status === "completed";
  const reference = str(data.reference) ?? str(meta.prepaid_reference);
  const refMatch = reference?.match(
    /^(?:ngn-plan|regional-plan)-(.+)-(basic|creator|professional)-(monthly|yearly)(?:-[A-Z]{3})?-[0-9a-f-]{36}$/,
  );
  const skuItem = catalogItem(str(meta.sku) ?? "");
  const item = skuItem?.kind === "prepaid" ? skuItem : null;
  const plan = (item?.plan ?? (refMatch?.[2] as PaidPlanId | undefined) ??
    (["basic", "creator", "professional"].includes(String(meta.plan))
      ? (meta.plan as PaidPlanId) : null));
  const period: BillingPeriodId =
    item?.period ?? (refMatch?.[3] as BillingPeriodId | undefined) ??
    (meta.period === "yearly" ? "yearly" : "monthly");
  const isPrepaidPlan =
    str(meta.kind) === "prepaid_plan" || Boolean(item) || Boolean(refMatch);
  const checkoutId = str(data.checkout_id) ?? str(data.checkout_session_id);
  return {
    paid,
    isPrepaidPlan,
    plan,
    period,
    accessDays: item?.accessDays ?? (period === "yearly" ? 365 : 30),
    amountUsd: item ? Number(item.usdAmount) : null,
    intro: (str(meta.sku) ?? "").startsWith("basic-intro-monthly-"),
    memberId: str(meta.member_id) ?? refMatch?.[1] ?? null,
    reference:
      (reference?.startsWith("ngn-plan-") || reference?.startsWith("regional-plan-") ? reference : null) ??
      (checkoutId ? `ngn-plan-checkout-${checkoutId}` : null),
    reason: !isPrepaidPlan ? "not_prepaid_plan"
      : !paid ? `not_paid:${paymentStatus || status || "unknown"}`
      : !plan ? "plan_unknown" : "ok",
  };
}
