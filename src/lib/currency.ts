"use client";
import { useEffect, useState } from "react";
import { CURRENCIES, formatUsdInCurrency, type Currency } from "./currencyRates";
export { CURRENCIES, type Currency };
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
  } catch {  }
  return CURRENCIES[0];
}
export function useCurrency() {
  const [currency, setCurrencyState] = useState<Currency>(CURRENCIES[0]);
  useEffect(() => {
    const refresh = () => {
      setCurrencyState(detect());
      try {
        if (window.localStorage.getItem(KEY)) return;
      } catch {  }
      fetch("/api/geo").then((r) => r.json()).then((d: { country?: string }) => {
        const code = d.country ? COUNTRY_CURRENCY[d.country] : undefined;
        const cur = CURRENCIES.find((c) => c.code === code);
        if (cur) setCurrencyState(cur);
      }).catch(() => {  });
    };
    refresh();
    window.addEventListener(CURRENCY_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(CURRENCY_CHANGED_EVENT, refresh);
  }, []);
  function setCurrency(code: string) {
    try {
      if (code === "AUTO") window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, code);
    } catch {  }
    window.dispatchEvent(new Event(CURRENCY_CHANGED_EVENT));
  }
  function fmt(usd: number): string {
    return formatUsdInCurrency(usd, currency.code);
  }
  /** Exact conversion for purchase/payment history (no price-card rounding). */
  function fmtPrecise(usd: number): string {
    return formatUsdInCurrency(usd, currency.code, true);
  }
  return { currency, setCurrency, fmt, fmtPrecise };
}
