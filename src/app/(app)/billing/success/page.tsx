"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { planInfo, type PlanId } from "@/lib/plan";

interface BillingStatus {
  plan?: string;
  period?: string;
  subscriptionStatus?: string | null;
  environment?: string | null;
  currentPeriodEnd?: string | null;
}

export default function BillingSuccessPage() {
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [checks, setChecks] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch("/api/billing/status", { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as BillingStatus | null;
        if (!cancelled && data) setStatus(data);
      } catch {
        // Keep polling briefly; the webhook is what activates the plan.
      }
      if (!cancelled) setChecks((c) => c + 1);
    }
    void poll();
    const timer = setInterval(() => void poll(), 3000);
    const stop = setTimeout(() => clearInterval(timer), 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, []);

  const active =
    status?.plan && status.plan !== "free" &&
    (status.subscriptionStatus === "active" ||
      status.subscriptionStatus === "trialing" ||
      status.subscriptionStatus === "past_due");
  const planName = active
    ? planInfo(status.plan as PlanId).name
    : null;

  return (
    <div>
      <PageHeader
        title={active ? `You're on ${planName} 🎉` : "Activating your plan…"}
        subtitle={
          active
            ? "Payment confirmed. Your new plan is active now."
            : "Thanks — Bachs is confirming your payment. This usually takes a few seconds; your plan activates automatically."
        }
      />
      <section className="rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.07] p-5">
        {active ? (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            {planName} · {status?.period} billing
            {status?.currentPeriodEnd
              ? ` · renews ${new Date(status.currentPeriodEnd).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`
              : ""}
            . Connect your platforms and start beaming.
          </p>
        ) : (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            {checks > 10
              ? "Still confirming. If this does not update in a minute, check the Billing page — or open a support ticket and we will sort it out. Do not pay again."
              : "Waiting for payment confirmation from Bachs…"}
          </p>
        )}
        {status?.environment === "sandbox" && (
          <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">
            Test mode (Bachs sandbox) — no real money moved.
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/accounts"
            className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
          >
            Connect platforms
          </Link>
          <Link
            href="/billing"
            className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/5"
          >
            View billing
          </Link>
        </div>
      </section>
    </div>
  );
}
