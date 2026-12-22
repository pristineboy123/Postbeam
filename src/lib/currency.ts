"use client";
import { useEffect, useState } from "react";
/** Regional pricing display. Base prices are USD; shown prices
 * convert by approximate rate. Actual charge (Stripe, later)
 * is in USD unless local pricing is set up there. */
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
const KEY = "postbeam-currency-v1";
export const CURRENCY_CHANGED_EVENT = "postbeam-currency-changed";
const COUNTRY_CURRENCY: Record<string, string> = {
  NG: "NGN", GB: "GBP", GH: "GHS", KE: "KES", ZA: "ZAR", IN: "INR", CA: "CAD", AU: "AUD",
  DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR", PT: "EUR", BE: "EUR", AT: "EUR", FI: "EUR", GR: "EUR",
};
function detect(): Currency {
  try {
    const saved = window.localStorage.getItem(KEY);
    const found = CURRENCIES.find((c) => c.code === saved);
    if (found) return found;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const lang = navigator.language || "";
    if (tz === "Africa/Lagos" || lang.endsWith("-NG")) return CURRENCIES[1];
    if (tz === "Africa/Accra" || lang.endsWith("-GH")) return CURRENCIES[4];
    if (tz === "Africa/Nairobi" || lang.endsWith("-KE")) return CURRENCIES[5];
    if (tz === "Africa/Johannesburg" || lang.endsWith("-ZA")) return CURRENCIES[6];
    if (tz === "Europe/London" || lang === "en-GB") return CURRENCIES[2];
    if (tz.startsWith("Europe/")) return CURRENCIES[3];
    if (tz.startsWith("Asia/Kolkata") || lang.endsWith("-IN")) return CURRENCIES[7];
    if (tz.startsWith("America/Toronto") || tz.startsWith("America/Vancouver") || lang === "en-CA") return CURRENCIES[8];
    if (tz.startsWith("Australia/") || lang === "en-AU") return CURRENCIES[9];
  } catch { /* default USD */ }
  return CURRENCIES[0];
}
export function useCurrency() {
  const [currency, setCurrencyState] = useState<Currency>(CURRENCIES[0]);
  useEffect(() => {
    const refresh = () => {
      setCurrencyState(detect());
      // Country pricing: visitor's current country wins over
      // timezone guess, unless they manually picked a currency.
      try {
        if (window.localStorage.getItem(KEY)) return;
      } catch { /* ignore */ }
      fetch("/api/geo").then((r) => r.json()).then((d: { country?: string }) => {
        const code = d.country ? COUNTRY_CURRENCY[d.country] : undefined;
        const cur = CURRENCIES.find((c) => c.code === code);
        if (cur) setCurrencyState(cur);
      }).catch(() => { /* timezone guess stands */ });
    };
    refresh();
    window.addEventListener(CURRENCY_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(CURRENCY_CHANGED_EVENT, refresh);
  }, []);
  function setCurrency(code: string) {
    try {
      if (code === "AUTO") window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, code);
    } catch { /* ignore */ }
    window.dispatchEvent(new Event(CURRENCY_CHANGED_EVENT));
  }
  function fmt(usd: number): string {
    const v = usd * currency.rate;
    const rounded = currency.decimals === 0 ? Math.round(v / 100) * 100 : Math.round(v * 100) / 100;
    const text = rounded.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(rounded) ? 0 : currency.decimals, maximumFractionDigits: currency.decimals });
    return `${currency.symbol}${text}`;
  }
  return { currency, setCurrency, fmt };
}
