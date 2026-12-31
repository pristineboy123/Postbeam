/**
 * Subscription date parsing/labelling shared by Admin UI and Bachs sync.
 * Real dates only: missing/invalid values stay null and render as —.
 */
export interface BachsSubscriptionDates {
  id: string | null;
  customerId: string | null;
  email: string | null;
  status: string | null;
  plan: string | null;
  period: string | null;
  startedAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
}

type Json = Record<string, unknown>;

function obj(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** ISO string, epoch seconds, or epoch milliseconds → ISO; else null. */
export function normalizeDateValue(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const ms = value < 10_000_000_000 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }
  const text = str(value);
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return normalizeDateValue(Number(text));
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function firstDate(...values: unknown[]): string | null {
  for (const value of values) {
    const date = normalizeDateValue(value);
    if (date) return date;
  }
  return null;
}

function skuPlanPeriod(sku: string | null): { plan: string | null; period: string | null } {
  if (!sku) return { plan: null, period: null };
  const match = sku.match(/^(basic|creator|professional)(?:-(monthly|yearly|intro))?/);
  if (!match) return { plan: null, period: null };
  return {
    plan: match[1],
    period: match[2] === "yearly" ? "yearly" : "monthly",
  };
}

/** Normalize a Bachs subscription object (list item or webhook payload). */
export function parseBachsSubscription(input: unknown): BachsSubscriptionDates {
  const root = obj(input);
  const nested = obj(root.subscription);
  const data = Object.keys(nested).length ? { ...root, ...nested } : root;
  const customer = obj(data.customer);
  const details = obj(data.customer_details);
  const metadata = obj(data.metadata);
  const product = obj(data.product);
  const productMetadata = obj(product.metadata);
  let sku = str(metadata.sku) ?? str(productMetadata.postbeam_sku);
  if (!sku && Array.isArray(data.items)) {
    for (const raw of data.items) {
      const itemProduct = obj(obj(raw).product);
      sku = str(obj(itemProduct.metadata).postbeam_sku);
      if (sku) break;
    }
  }
  const fromSku = skuPlanPeriod(sku);
  const cycle = obj(data.billing_cycle);
  const period =
    str(metadata.period) ??
    fromSku.period ??
    (cycle.interval === "year" ? "yearly" : cycle.interval === "month" ? "monthly" : null);
  const status = str(data.status)?.toLowerCase() ?? null;
  return {
    id:
      str(data.subscription_id) ??
      str(nested.id) ??
      (typeof data.id === "string" && data.id.startsWith("sub_") ? data.id : null),
    customerId:
      str(data.customer_id) ?? str(customer.id) ?? str(customer.customer_id),
    email: (
      str(customer.email) ??
      str(details.email) ??
      str(data.email) ??
      str(data.customer_email)
    )?.toLowerCase() ?? null,
    status,
    plan: str(metadata.plan) ?? fromSku.plan,
    period,
    startedAt: firstDate(
      data.subscription_started_at,
      data.started_at,
      data.start_date,
      data.current_period_start,
      data.created_at,
      data.created,
    ),
    currentPeriodStart: firstDate(
      data.current_period_start,
      data.period_start,
      data.started_at,
      data.start_date,
    ),
    currentPeriodEnd: firstDate(
      data.current_period_end,
      data.period_end,
      data.next_billing_date,
      data.next_billing_at,
      data.renewal_date,
      data.renews_at,
      data.expires_at,
    ),
    cancelAtPeriodEnd:
      data.cancel_at_period_end === true ||
      status === "canceled" ||
      status === "cancelled",
    cancelledAt: firstDate(
      data.cancelled_at,
      data.canceled_at,
      data.ended_at,
      data.cancelled_on,
      data.canceled_on,
    ),
  };
}

export interface MemberDateFields {
  plan?: string | null;
  paidPlan?: string | null;
  planSource?: string | null;
  subscriptionStatus?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean | null;
  grantUntil?: string | null;
  grantedPlan?: string | null;
  prepaidUntil?: string | null;
  prepaidPlan?: string | null;
  rewardUntil?: string | null;
  rewardPlan?: string | null;
}

export function subscriptionIsCancelled(member: MemberDateFields): boolean {
  const status = (member.subscriptionStatus ?? "").toLowerCase();
  return (
    member.cancelAtPeriodEnd === true ||
    status === "canceled" ||
    status === "cancelled" ||
    status === "expired"
  );
}

/**
 * One-line date for the Admin member list: when the member's current
 * effective plan renews or ends. Free members get —.
 */
export function memberPlanDateLabel(
  member: MemberDateFields,
  formatDate: (iso: string) => string,
  now: number = Date.now(),
): string {
  const source = member.planSource ?? "free";
  if (source === "owner") return "No expiry";
  if (source === "paid") {
    if (!member.currentPeriodEnd) return "Renewal date —";
    return subscriptionIsCancelled(member)
      ? `Ends ${formatDate(member.currentPeriodEnd)}`
      : `Renews ${formatDate(member.currentPeriodEnd)}`;
  }
  if (source === "prepaid") {
    return member.prepaidUntil ?? member.currentPeriodEnd
      ? `Paid until ${formatDate((member.prepaidUntil ?? member.currentPeriodEnd) as string)}`
      : "Paid (naira) —";
  }
  if (source === "granted") {
    return member.grantUntil
      ? `Granted until ${formatDate(member.grantUntil)}`
      : "Granted · no expiry";
  }
  if (source === "referral") {
    return member.rewardUntil
      ? `Referral until ${formatDate(member.rewardUntil)}`
      : "Referral · —";
  }
  // Effective Free, but a paid layer may still be ending / a grant may be
  // expired — the list stays honest with — and details carry the dates.
  void now;
  return "—";
}
