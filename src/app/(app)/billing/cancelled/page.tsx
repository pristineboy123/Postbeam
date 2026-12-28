"use client";

import { useEffect } from "react";
import Link from "next/link";
import { clearPendingCreditPurchase } from "@/lib/useXCredits";
import { PageHeader } from "@/components/ui";

export default function BillingCancelledPage() {
  useEffect(() => {
    clearPendingCreditPurchase();
  }, []);
  return (
    <div>
      <PageHeader
        title="Checkout cancelled"
        subtitle="No payment was taken and your plan is unchanged."
      />
      <section className="rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-5 dark:border-white/10 dark:bg-white/[0.03]">
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          You can upgrade anytime from the Billing page — Starter starts at
          $1 for the first month.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/billing"
            className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
          >
            Back to plans
          </Link>
          <Link
            href="/dashboard"
            className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/5"
          >
            Dashboard
          </Link>
        </div>
      </section>
    </div>
  );
}
