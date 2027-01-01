/**
 * X posting credits (Pro only).
 * X charges Postbeam per post, so one X post costs 5 credits.
 * Pro includes 150 free credits, granted once when you go Pro (5 x 30 posts).
 * Extra credits: $0.50 per 5 credits = $0.10 per credit.
 */
export const X_CREDITS_PER_POST = 5;
export const X_FREE_CREDITS = 150;
export const X_CREDIT_PACKS = [
  { credits: 100, priceUsd: 10, sku: "x-credits-100" },
  { credits: 200, priceUsd: 20, sku: "x-credits-200" },
  { credits: 500, priceUsd: 50, sku: "x-credits-500" },
] as const;
export type XCreditPack = (typeof X_CREDIT_PACKS)[number];
export function xCreditPack(credits: unknown): XCreditPack | null {
  return X_CREDIT_PACKS.find((p) => p.credits === Number(credits)) ?? null;
}

/**
 * Canonical USD price of a credit-pack purchase. Flutterwave collection events can
 * report a local-currency settlement amount (e.g. ₦30,447.50 for the $20
 * pack); that figure must never be stored/displayed as USD. For a known
 * pack the pack price always wins over any reported/stored amount, which
 * also repairs historical ledger rows in display without rewriting the DB.
 */
export function creditPurchasePriceUsd(credits: number, storedAmountUsd?: number | null): number {
  const pack = xCreditPack(credits);
  if (pack) return pack.priceUsd;
  if (storedAmountUsd != null && Number.isFinite(storedAmountUsd) && storedAmountUsd > 0) return storedAmountUsd;
  return credits > 0 ? credits / 10 : 0;
}

/** Credits encoded in a purchase reference/id, e.g. x-credit-purchase-200-… */
export function creditsFromPurchaseReference(reference: string | null | undefined): number | null {
  const match = String(reference ?? "").match(/x-credit-purchase-(\d+)-/);
  if (!match) return null;
  const credits = Number(match[1]);
  return xCreditPack(credits) ? credits : null;
}
