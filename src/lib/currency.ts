"use client";
import { useEffect, useLayoutEffect, useState } from "react";
import { CURRENCIES, formatUsdInCurrency, type Currency } from "./currencyRates";
export { CURRENCIES, type Currency };
const KEY = "postbeam-currency-v1";
export const CURRENCY_CHANGED_EVENT = "postbeam-currency-changed";
const COUNTRY_CURRENCY: Record<string, string> = {
  NG: "NGN", GB: "GBP", GH: "GHS", KE: "KES", ZA: "ZAR", IN: "INR", CA: "CAD", AU: "AUD",
  TZ: "TZS", UG: "UGX", RW: "RWF", MW: "MWK", ZM: "ZMW",
  CM: "XAF", GA: "XAF", CG: "XAF", TD: "XAF", GQ: "XAF", CF: "XAF",
  SN: "XOF", CI: "XOF", ML: "XOF", BF: "XOF", NE: "XOF", TG: "XOF", BJ: "XOF", GW: "XOF",
  DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR", PT: "EUR", BE: "EUR", AT: "EUR", FI: "EUR", GR: "EUR",
  PL: "EUR", SE: "EUR", DK: "EUR", NO: "EUR", CH: "EUR", CZ: "EUR", HU: "EUR", RO: "EUR", BG: "EUR", HR: "EUR", SK: "EUR", SI: "EUR", LT: "EUR", LV: "EUR", EE: "EUR", LU: "EUR", MT: "EUR", CY: "EUR",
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
    const byCode = (code: string) => CURRENCIES.find((c) => c.code === code) ?? CURRENCIES[0];
    if (tz === "Africa/Dar_es_Salaam" || lang.endsWith("-TZ")) return byCode("TZS");
    if (tz === "Africa/Kampala" || lang.endsWith("-UG")) return byCode("UGX");
    if (tz === "Africa/Kigali" || lang.endsWith("-RW")) return byCode("RWF");
    if (tz === "Africa/Blantyre" || lang.endsWith("-MW")) return byCode("MWK");
    if (tz === "Africa/Lusaka" || lang.endsWith("-ZM")) return byCode("ZMW");
    if (["Africa/Douala","Africa/Libreville","Africa/Brazzaville","Africa/Ndjamena","Africa/Malabo","Africa/Bangui"].includes(tz)) return byCode("XAF");
    if (["Africa/Dakar","Africa/Abidjan","Africa/Bamako","Africa/Ouagadougou","Africa/Niamey","Africa/Lome","Africa/Porto-Novo","Africa/Bissau"].includes(tz)) return byCode("XOF");
    if (tz === "Europe/London" || lang === "en-GB") return CURRENCIES[2];
    if (tz.startsWith("Europe/")) return CURRENCIES[3];
    if (tz.startsWith("Asia/Kolkata") || lang.endsWith("-IN")) return CURRENCIES[7];
    if (tz.startsWith("America/Toronto") || tz.startsWith("America/Vancouver") || lang === "en-CA") return CURRENCIES[8];
    if (tz.startsWith("Australia/") || lang === "en-AU") return CURRENCIES[9];
  } catch {  }
  return CURRENCIES[0];
}
// Shared resolved currency: detection runs once per page load, not once per
// component. Without this, the checkout modal remounted, re-detected from
// timezone (NGN) and flashed it before the geo lookup (e.g. GBP on a VPN)
// settled — while the Billing page behind it already showed GBP.
let resolvedCurrency: Currency | null = null;
let resolving = false;
const listeners = new Set<() => void>();
function publish() { listeners.forEach((fn) => fn()); }
function savedCurrency(): Currency | null {
  try {
    return CURRENCIES.find((c) => c.code === window.localStorage.getItem(KEY)) ?? null;
  } catch { return null; }
}
function resolveCurrency() {
  if (resolvedCurrency || resolving) return;
  const saved = savedCurrency();
  if (saved) { resolvedCurrency = saved; publish(); return; }
  resolving = true;
  const fallback = detect();
  fetch("/api/geo").then((r) => r.json()).then((d: { country?: string }) => {
    const code = d.country ? COUNTRY_CURRENCY[d.country] : undefined;
    resolvedCurrency = CURRENCIES.find((c) => c.code === code) ?? fallback;
  }).catch(() => { resolvedCurrency = fallback; })
    .finally(() => { resolving = false; publish(); });
}
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
export function useCurrency() {
  const [, setTick] = useState(0);
  useIsoLayoutEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    listeners.add(refresh);
    resolveCurrency();
    refresh();
    return () => { listeners.delete(refresh); };
  }, []);
  // Until detection settles, currency is provisional (USD placeholder) and
  // ready is false: price formatters show a neutral placeholder instead of
  // flashing a currency that geo detection is about to replace.
  const currency = resolvedCurrency ?? CURRENCIES[0];
  const ready = resolvedCurrency !== null;
  function setCurrency(code: string) {
    try {
      if (code === "AUTO") window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, code);
    } catch {  }
    resolvedCurrency = null;
    resolveCurrency();
    publish();
    window.dispatchEvent(new Event(CURRENCY_CHANGED_EVENT));
  }
  function fmt(usd: number): string {
    return ready ? formatUsdInCurrency(usd, currency.code) : "…";
  }
  /** Exact conversion for purchase/payment history (no price-card rounding). */
  function fmtPrecise(usd: number): string {
    return ready ? formatUsdInCurrency(usd, currency.code, true) : "…";
  }
  return { currency, ready, setCurrency, fmt, fmtPrecise };
}
