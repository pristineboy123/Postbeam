/**
 * X posting credits (Pro only).
 * X charges Postbeam per post, so one X post costs 5 credits.
 * Pro includes 150 free credits every 30 days (5 x 30 posts).
 * Extra credits: $0.50 per 5 credits = $0.10 per credit.
 */
export const X_CREDITS_PER_POST = 5;
export const X_FREE_CREDITS_PER_30_DAYS = 150;
export const X_CREDIT_PACKS = [
  { credits: 100, priceUsd: 10, sku: "x-credits-100" },
  { credits: 200, priceUsd: 20, sku: "x-credits-200" },
  { credits: 500, priceUsd: 50, sku: "x-credits-500" },
] as const;
export type XCreditPack = (typeof X_CREDIT_PACKS)[number];
export function xCreditPack(credits: unknown): XCreditPack | null {
  return X_CREDIT_PACKS.find((p) => p.credits === Number(credits)) ?? null;
}
