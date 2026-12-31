/** Subscription date labelling for Admin. */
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
      : "Paid —";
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
