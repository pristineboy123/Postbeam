import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Pure Paystack helpers (no DB/framework imports) for direct unit tests.
 *
 * Paystack Nigeria design (docs.paystack.com, checked 2026-12-31):
 * - A Paystack Plan has ONE fixed amount + interval; adding its plan_code
 *   to a transaction charges that amount today and auto-renews it.
 * - There is no first-cycle discount on a plan, so Starter's ₦1,600 first
 *   month is a one-time card transaction, then we create the ₦12,400/mo
 *   subscription with start_date one month out using that card's reusable
 *   authorization (create-subscription endpoint). Renewals then bill
 *   ₦12,400 automatically. Every other plan/period is a normal plan
 *   transaction (charge today, auto-renew).
 * - Amounts are kobo (NGN subunit).
 * - Webhooks: legacy x-paystack-signature = HMAC-SHA512(raw body, secret
 *   key); newer Paystack-Signature t=..,v1=<keyid>:<hex> = HMAC-SHA512
 *   over "t.rawBody" with the whsec_ signing secret. We verify either.
 */

export type PaystackEnvironment = "test" | "live";
export type PaidPlanId = "basic" | "creator" | "professional";
export type BillingPeriodId = "monthly" | "yearly";

export function paystackEnvironment(
  secretKey: string | undefined | null,
): PaystackEnvironment | null {
  const key = secretKey?.trim() ?? "";
  if (key.startsWith("sk_test_")) return "test";
  if (key.startsWith("sk_live_")) return "live";
  return null;
}

export interface PaystackPlanItem {
  sku: string;
  name: string;
  description: string;
  plan: PaidPlanId;
  period: BillingPeriodId;
  interval: "monthly" | "annually";
  /** NGN whole naira. */
  amountNgn: number;
  /** Kobo, as the Paystack API expects. */
  amountKobo: number;
  /** Canonical USD value for MRR/history (display rate 1550). */
  usdAmount: number;
}

/** Exact Nigeria prices shown on the pricing cards. */
export const PAYSTACK_PLANS: PaystackPlanItem[] = [
  { sku: "paystack-basic-monthly", name: "Postbeam Starter (monthly)", description: "YouTube + TikTok posting, 100 scheduled posts/month. Auto-renews monthly; cancel anytime in Postbeam Billing.", plan: "basic", period: "monthly", interval: "monthly", amountNgn: 12400, amountKobo: 1240000, usdAmount: 8 },
  { sku: "paystack-basic-yearly", name: "Postbeam Starter (yearly)", description: "YouTube + TikTok posting, 100 scheduled posts/month. Billed yearly (40% off), auto-renews; cancel anytime in Postbeam Billing.", plan: "basic", period: "yearly", interval: "annually", amountNgn: 89300, amountKobo: 8930000, usdAmount: 57.6 },
  { sku: "paystack-creator-monthly", name: "Postbeam Creator (monthly)", description: "All 4 video platforms, unlimited scheduled posts and connected accounts. Auto-renews monthly; cancel anytime in Postbeam Billing.", plan: "creator", period: "monthly", interval: "monthly", amountNgn: 32600, amountKobo: 3260000, usdAmount: 21 },
  { sku: "paystack-creator-yearly", name: "Postbeam Creator (yearly)", description: "All 4 video platforms, unlimited scheduled posts and connected accounts. Billed yearly (40% off), auto-renews; cancel anytime in Postbeam Billing.", plan: "creator", period: "yearly", interval: "annually", amountNgn: 234400, amountKobo: 23440000, usdAmount: 151.2 },
  { sku: "paystack-professional-monthly", name: "Postbeam Pro (monthly)", description: "All 4 video platforms plus pro features: team seats, advanced analytics, weekly report. Auto-renews monthly; cancel anytime in Postbeam Billing.", plan: "professional", period: "monthly", interval: "monthly", amountNgn: 77500, amountKobo: 7750000, usdAmount: 50 },
  { sku: "paystack-professional-yearly", name: "Postbeam Pro (yearly)", description: "All 4 video platforms plus pro features. Billed yearly (40% off), auto-renews; cancel anytime in Postbeam Billing.", plan: "professional", period: "yearly", interval: "annually", amountNgn: 558000, amountKobo: 55800000, usdAmount: 360 },
];

export const PAYSTACK_INTRO = {
  amountNgn: 1600,
  amountKobo: 160000,
  usdAmount: 1,
  plan: "basic" as PaidPlanId,
  period: "monthly" as BillingPeriodId,
};

export function paystackPlan(plan: PaidPlanId, period: BillingPeriodId): PaystackPlanItem {
  return PAYSTACK_PLANS.find((p) => p.plan === plan && p.period === period) as PaystackPlanItem;
}

export function paystackPlanBySku(sku: string | null | undefined): PaystackPlanItem | null {
  return PAYSTACK_PLANS.find((p) => p.sku === sku) ?? null;
}

/**
 * Nigeria checkout routing: Paystack (auto-renew) is the default when its
 * keys are present; Bachs one-time stays available as an explicit choice
 * and is the fallback when Paystack is not configured. Other currencies
 * never use Paystack.
 */
export function chooseNigeriaProvider(input: {
  currency: string | null | undefined;
  requested?: string | null;
  paystackConfigured: boolean;
}): "paystack" | "bachs" | null {
  if (String(input.currency ?? "").toUpperCase() !== "NGN") return null;
  if (input.requested === "bachs") return "bachs";
  return input.paystackConfigured ? "paystack" : "bachs";
}

/** Paystack subscription status → Postbeam subscription_status. */
export function mapPaystackStatus(status: string | null | undefined): string {
  switch ((status ?? "").toLowerCase()) {
    case "active": return "active";
    case "non-renewing": return "active"; // access until next_payment_date
    case "attention": return "past_due";
    case "completed":
    case "cancelled":
    case "canceled": return "canceled";
    default: return (status ?? "active").toLowerCase();
  }
}

export function paystackStatusGrantsAccess(status: string | null | undefined): boolean {
  return ["active", "non-renewing", "attention"].includes((status ?? "").toLowerCase());
}

/** Add one billing period, clamping month-end (Jan 31 → Feb 28). */
export function addBillingPeriod(from: Date, period: BillingPeriodId): Date {
  const d = new Date(from.getTime());
  if (period === "yearly") {
    d.setUTCFullYear(d.getUTCFullYear() + 1);
    return d;
  }
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a.trim().toLowerCase(), "utf8");
  const bb = Buffer.from(b.trim().toLowerCase(), "utf8");
  if (ba.length !== bb.length || ba.length === 0) return false;
  return timingSafeEqual(ba, bb);
}

export interface PaystackSignatureInput {
  rawBody: string;
  /** Legacy x-paystack-signature header (HMAC-SHA512 of raw body, secret key). */
  legacySignature?: string | null;
  /** Newer Paystack-Signature header: t=<unix>,v1=<keyid>:<hex>[,...] */
  signatureHeader?: string | null;
  secretKey: string;
  /** Optional whsec_ signing secret (PAYSTACK_WEBHOOK_SECRET). */
  webhookSecret?: string | null;
  toleranceSeconds?: number;
  nowSeconds?: number;
}

export function verifyPaystackSignature(input: PaystackSignatureInput): boolean {
  const secret = input.secretKey?.trim() ?? "";
  // New scheme first when a signing secret is configured.
  if (input.signatureHeader && input.webhookSecret?.trim()) {
    let timestamp = "";
    const candidates: string[] = [];
    for (const part of input.signatureHeader.split(",")) {
      const eq = part.indexOf("=");
      if (eq === -1) continue;
      const name = part.slice(0, eq).trim();
      const value = part.slice(eq + 1).trim();
      if (name === "t") timestamp = value;
      else if (name === "v1" && value) {
        const colon = value.indexOf(":");
        candidates.push(colon === -1 ? value : value.slice(colon + 1));
      }
    }
    const ts = Number(timestamp);
    const tolerance = input.toleranceSeconds ?? 300;
    const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (timestamp && candidates.length && Number.isFinite(ts) && Math.abs(now - ts) <= tolerance) {
      const expected = createHmac("sha512", input.webhookSecret.trim())
        .update(`${timestamp}.${input.rawBody}`, "utf8")
        .digest("hex");
      if (candidates.some((c) => safeEqualHex(c, expected))) return true;
    }
    // Fall through to legacy: during rollout both headers may be present.
  }
  if (!secret || !input.legacySignature) return false;
  const expected = createHmac("sha512", secret)
    .update(input.rawBody, "utf8")
    .digest("hex");
  return safeEqualHex(input.legacySignature, expected);
}

type Json = Record<string, unknown>;
function obj(v: unknown): Json {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
}
function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}
function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** Metadata may arrive as an object or a JSON string. */
export function paystackMetadata(data: Json): Json {
  const raw = data.metadata;
  if (typeof raw === "string") {
    try { return obj(JSON.parse(raw)); } catch { return {}; }
  }
  return obj(raw);
}

export interface PaystackChargeEvent {
  paid: boolean;
  /** Our checkout kind: paystack_plan | paystack_intro | null (renewal). */
  kind: string | null;
  plan: PaidPlanId | null;
  period: BillingPeriodId;
  intro: boolean;
  memberId: string | null;
  reference: string | null;
  amountKobo: number | null;
  currency: string | null;
  customerCode: string | null;
  customerEmail: string | null;
  authorizationCode: string | null;
  authorizationReusable: boolean;
  switchFromSubscriptionCode: string | null;
  paidAt: string | null;
}

/** Parse a charge.success payload (first payment, intro, or renewal). */
export function parsePaystackCharge(data: Json): PaystackChargeEvent {
  const meta = paystackMetadata(data);
  const customer = obj(data.customer);
  const authorization = obj(data.authorization);
  const planObj = obj(data.plan);
  const skuItem = paystackPlanBySku(str(meta.sku));
  const metaPlan = ["basic", "creator", "professional"].includes(String(meta.plan))
    ? (meta.plan as PaidPlanId) : null;
  const kind = str(meta.kind);
  return {
    paid: (str(data.status) ?? "").toLowerCase() === "success",
    kind,
    plan: skuItem?.plan ?? metaPlan,
    period: skuItem?.period ?? (meta.period === "yearly" ? "yearly" : "monthly"),
    intro: kind === "paystack_intro",
    memberId: str(meta.member_id),
    reference: str(data.reference),
    amountKobo: num(data.amount),
    currency: str(data.currency) ?? str(planObj.currency),
    customerCode: str(customer.customer_code),
    customerEmail: str(customer.email)?.toLowerCase() ?? null,
    authorizationCode: str(authorization.authorization_code),
    authorizationReusable: authorization.reusable === true,
    switchFromSubscriptionCode: str(meta.switch_from),
    paidAt: str(data.paid_at) ?? str(data.paidAt) ?? str(data.created_at),
  };
}

export interface PaystackSubscriptionEvent {
  subscriptionCode: string | null;
  emailToken: string | null;
  status: string | null;
  amountKobo: number | null;
  nextPaymentDate: string | null;
  createdAt: string | null;
  customerCode: string | null;
  customerEmail: string | null;
  planCode: string | null;
  planInterval: string | null;
  planAmountKobo: number | null;
}

/** Parse subscription.create / not_renew / disable payloads. */
export function parsePaystackSubscription(data: Json): PaystackSubscriptionEvent {
  const customer = obj(data.customer);
  const plan = obj(data.plan);
  return {
    subscriptionCode: str(data.subscription_code),
    emailToken: str(data.email_token),
    status: str(data.status)?.toLowerCase() ?? null,
    amountKobo: num(data.amount),
    nextPaymentDate: str(data.next_payment_date),
    createdAt: str(data.createdAt) ?? str(data.created_at),
    customerCode: str(customer.customer_code),
    customerEmail: str(customer.email)?.toLowerCase() ?? null,
    planCode: str(plan.plan_code),
    planInterval: str(plan.interval),
    planAmountKobo: num(plan.amount),
  };
}

/** Identify plan/period from a Paystack plan amount+interval (renewals). */
export function paystackPlanByAmountInterval(
  amountKobo: number | null,
  interval: string | null,
): PaystackPlanItem | null {
  if (amountKobo == null) return null;
  return PAYSTACK_PLANS.find(
    (p) => p.amountKobo === amountKobo &&
      (!interval || p.interval === interval.toLowerCase()),
  ) ?? null;
}
