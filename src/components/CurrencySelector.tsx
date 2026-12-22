"use client";
import { CURRENCIES, useCurrency } from "@/lib/currency";
export default function CurrencySelector() {
  const { currency, setCurrency } = useCurrency();
  return (
    <label className="inline-flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
      Currency
      <select value={currency.code} onChange={(e) => setCurrency(e.target.value)} aria-label="Display currency"
        className="rounded-xl border border-zinc-900/15 bg-transparent px-3 py-2 text-sm font-medium text-zinc-900 outline-none dark:border-white/15 dark:text-white">
        <option value="AUTO" className="text-zinc-900">Auto — my country</option>
        {CURRENCIES.map((c) => <option key={c.code} value={c.code} className="text-zinc-900">{c.code} {c.symbol} — {c.label}</option>)}
      </select>
    </label>
  );
}
