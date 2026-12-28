/**
 * Display-currency rates, shared by client pricing and server billing
 * normalization. Postbeam prices and Bachs checkout amounts are canonical
 * USD; regional amounts are display conversions from USD using these
 * approximate rates. Bachs may report a collection/settlement amount in a
 * local currency (e.g. NGN) — such an amount must be converted back to USD
 * before it is stored as a USD amount or shown in another currency.
 */
export interface Currency { code: string; symbol: string; rate: number; label: string; decimals: number }

export const CURRENCIES: Currency[] = [
  { code: "USD", symbol: "$", rate: 1, label: "US Dollar", decimals: 2 },
  { code: "NGN", symbol: "₦", rate: 1550, label: "Nigerian Naira", decimals: 0 },
  { code: "GBP", symbol: "£", rate: 0.79, label: "British Pound", decimals: 2 },
  { code: "EUR", symbol: "€", rate: 0.92, label: "Euro", decimals: 2 },
  { code: "GHS", symbol: "GH₵", rate: 15.5, label: "Ghanaian Cedi", decimals: 2 },
  { code: "KES", symbol: "KSh", rate: 129, label: "Kenyan Shilling", decimals: 0 },
  { code: "ZAR", symbol: "R", rate: 18.2, label: "South African Rand", decimals: 2 },
  { code: "INR", symbol: "₹", rate: 84, label: "Indian Rupee", decimals: 0 },
  { code: "CAD", symbol: "CA$", rate: 1.36, label: "Canadian Dollar", decimals: 2 },
  { code: "AUD", symbol: "A$", rate: 1.52, label: "Australian Dollar", decimals: 2 },
];

export function currencyByCode(code: string | null | undefined): Currency {
  return CURRENCIES.find((c) => c.code === String(code ?? "").toUpperCase()) ?? CURRENCIES[0];
}

/**
 * Format a canonical USD amount in a display currency.
 * Marketing prices (precise=false) round zero-decimal currencies to the
 * nearest 100 for tidy price cards. History/activity amounts
 * (precise=true) convert exactly and always show the currency's decimals,
 * e.g. $20 -> €18.40 and $50 -> €46.00, $20 -> ₦31,000.
 */
export function formatUsdInCurrency(usd: number, code: string, precise = false): string {
  const currency = currencyByCode(code);
  const value = usd * currency.rate;
  const rounded = precise
    ? Math.round(value * 10 ** currency.decimals) / 10 ** currency.decimals
    : currency.decimals === 0
      ? Math.round(value / 100) * 100
      : Math.round(value * 100) / 100;
  const text = rounded.toLocaleString("en-US", {
    minimumFractionDigits: precise ? currency.decimals : Number.isInteger(rounded) ? 0 : currency.decimals,
    maximumFractionDigits: currency.decimals,
  });
  return `${currency.symbol}${text}`;
}

/** Convert an amount reported in `code` back to canonical USD. */
export function amountToUsd(amount: number, code: string | null | undefined): number {
  if (!Number.isFinite(amount)) return 0;
  const currency = CURRENCIES.find((c) => c.code === String(code ?? "").toUpperCase());
  if (!currency || currency.code === "USD") return amount;
  return amount / currency.rate;
}
