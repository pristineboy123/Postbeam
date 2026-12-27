import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Pure Bachs helpers with no database or framework imports, so they can be
 * unit-tested directly (scripts/test-bachs.mjs).
 *
 * Bachs notes that shaped this design (docs.bachs.io, checked 2026-12-22):
 * - Subscriptions are created by completing checkout for a recurring
 *   product; there is no create-subscription endpoint.
 * - Subscriptions bill USD cards only today, so Postbeam's regional prices
 *   stay display conversions and checkout charges the USD base price.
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
  /** USD amount as a decimal string, as the Bachs API expects. */
  amount: string;
  interval: "month" | "year" | "one_time";
  plan: PaidPlanId;
  period: BillingPeriodId;
  kind: "standard" | "intro" | "retention" | "credits";
  credits?: number;
}

export const BACHS_CATALOG: CatalogItem[] = [
  {
    sku: "basic-intro-monthly",
    name: "Postbeam Starter — first month",
    description:
      "Starter plan first-month offer: YouTube + TikTok posting. Renews at $8/month after the first month.",
    amount: "1.00",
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
    interval: "one_time",
    plan: "professional",
    period: "monthly",
    kind: "credits",
    credits: pack.credits,
  });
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
