"use client";
import { CURRENCIES, useCurrency } from "@/lib/currency";
export default function CurrencySelector() {
  const { currency, ready, setCurrency } = useCurrency();
  return (
    <label className="inline-flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
      Currency
      <select value={ready ? currency.code : "AUTO"} onChange={(e) => setCurrency(e.target.value)} aria-label="Display currency"
        className="rounded-xl border border-zinc-900/15 bg-white px-3 py-2 text-sm font-medium text-zinc-900 outline-none transition focus:border-red-500/60 dark:border-white/15 dark:bg-zinc-900 dark:text-white">
        <option value="AUTO">Auto — my country</option>
        {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} {c.symbol} — {c.label}</option>)}
      </select>
    </label>
  );
}
