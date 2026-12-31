export interface YearlyPromoSession {
  signedIn: boolean;
  isOwner: boolean;
  paidPlan?: string | null;
  billingPeriod?: string | null;
  subscriptionStatus?: string | null;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string | null;
}

/**
 * The yearly-plans banner has no dismiss button. It keeps showing to
 * signed-out visitors, Free members and monthly subscribers, and only
 * stops once the member actually has a yearly paid subscription.
 * A yearly subscription cancelled for period-end still counts until the
 * paid year runs out. The owner (automatic Pro, no subscription) never
 * sees the promotion.
 */
export function hasYearlySubscription(
  session: YearlyPromoSession | null,
  now: number = Date.now(),
): boolean {
  if (!session?.signedIn) return false;
  if (!session.paidPlan || session.paidPlan === "free") return false;
  if (session.billingPeriod !== "yearly") return false;

  const periodEnd = session.currentPeriodEnd
    ? new Date(session.currentPeriodEnd).getTime()
    : null;
  const periodStillRunning =
    periodEnd !== null && Number.isFinite(periodEnd) && periodEnd > now;
  if (periodEnd !== null && !periodStillRunning) return false;

  const status = (session.subscriptionStatus ?? "").toLowerCase();
  if (status === "active" || status === "trialing" || status === "past_due") {
    return true;
  }
  // Cancelled yearly plans keep access until the paid period ends.
  return periodStillRunning &&
    (session.cancelAtPeriodEnd === true ||
      status === "canceled" ||
      status === "cancelled");
}

export function shouldShowYearlyPromo(
  session: YearlyPromoSession | null,
): boolean {
  // Wait for the session check so yearly subscribers and the owner never
  // see the banner flash before it hides.
  if (session === null) return false;
  if (session.isOwner) return false;
  return !hasYearlySubscription(session);
}
