"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { planInfo, type PlanId } from "@/lib/plan";
import {
  clearPendingCreditPurchase,
  creditCheckMessage,
  isClearableCreditVerdict,
  loadPendingCreditPurchase,
  purchaseConfirmed,
  reconcileCreditPurchase,
  recentPurchaseConfirmed,
  useXCredits,
  type PendingCreditPurchase,
} from "@/lib/useXCredits";
import { X_CREDITS_POLL_MS } from "@/lib/polling";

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
  const [creditMode, setCreditMode] = useState<{ credits: number } | null>(null);
  const [pending, setPending] = useState<PendingCreditPurchase | null>(null);
  const [creditTimedOut, setCreditTimedOut] = useState(false);
  const [creditPollCycle, setCreditPollCycle] = useState(0);
  const [creditNotice, setCreditNotice] = useState("");
  const [checkingCredits, setCheckingCredits] = useState(false);
  // Fast live polling while confirming a credit purchase.
  const { xCredits, refreshXCredits } = useXCredits(creditMode ? 2500 : X_CREDITS_POLL_MS);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("kind") === "x_credits") {
      const credits = Number(params.get("credits"));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- URL/sessionStorage are browser-only
      setCreditMode({ credits: [100, 200, 500].includes(credits) ? credits : 0 });
      const stored = loadPendingCreditPurchase();
      const checkoutId = params.get("checkout_id") ?? window.location.href.match(/checkout_id=([^&?]+)/)?.[1] ?? null;
      setPending(stored ? { ...stored, checkoutId: checkoutId ?? stored.checkoutId ?? null } : checkoutId ? { credits, reference: null, checkoutId, balanceBefore: null, startedAt: Date.now() } : null);
    }
  }, []);

  const creditConfirmed = creditMode
    ? pending
      ? purchaseConfirmed(xCredits, pending)
      : // Returned in a different browser/session: only claim success when
        // the server ledger shows a matching purchase in the last 15 min.
        recentPurchaseConfirmed(xCredits, creditMode.credits)
    : false;

  useEffect(() => {
    if (creditConfirmed) clearPendingCreditPurchase();
  }, [creditConfirmed]);
  useEffect(() => {
    if (!creditMode || creditConfirmed || !pending?.checkoutId) return;
    let cancelled = false;
    const run = () => void reconcileCreditPurchase(pending).then((result) => {
      if (cancelled) return;
      if (result.status !== "paid" && isClearableCreditVerdict(result.status)) {
        clearPendingCreditPurchase();
        setPending(null);
        setCreditNotice(creditCheckMessage(result.status, pending.credits));
        setCreditTimedOut(true);
      }
      void refreshXCredits();
    });
    run();
    const timer = setInterval(run, 6000);
    const stop = setTimeout(() => clearInterval(timer), 120000);
    return () => { cancelled = true; clearInterval(timer); clearTimeout(stop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pending identity is stable for this return
  }, [creditMode, creditConfirmed, pending?.checkoutId, creditPollCycle]);

  useEffect(() => {
    if (!creditMode || creditConfirmed) return;
    const stop = setTimeout(() => setCreditTimedOut(true), 90000);
    return () => clearTimeout(stop);
  }, [creditMode, creditConfirmed, creditPollCycle]);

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

  if (creditMode) {
    return (
      <div>
        <PageHeader
          title={
            creditConfirmed
              ? `${creditMode.credits} X credits added 🎉`
              : "Confirming your credits…"
          }
          subtitle={
            creditConfirmed
              ? `Payment confirmed. Your new balance is ${xCredits?.balance ?? "—"} credits.`
              : "Thanks — Bachs is confirming your payment. Your credits appear automatically the moment the confirmation lands; this page checks live, so no refresh is needed."
          }
        />
        <section className="rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.07] p-5">
          {creditConfirmed ? (
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              Balance: <strong>{xCredits?.balance} credits</strong>. The
              purchase is listed under Credit purchases &amp; activity in
              Billing, and the Dashboard credits button already shows the
              new balance.
            </p>
          ) : (
            <p role="status" className="text-sm text-zinc-700 dark:text-zinc-300">
              {creditNotice
                ? creditNotice
                : creditTimedOut
                  ? "Still confirming — this can take a little longer sometimes. Your credits will appear in Billing automatically when Bachs confirms; please do not pay again. If they have not appeared after a few minutes, open a support ticket."
                  : `Waiting for payment confirmation from Bachs… Current balance: ${xCredits ? xCredits.balance : "—"} credits.`}
            </p>
          )}
          {xCredits?.environment === "sandbox" && (
            <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">
              Test mode (Bachs sandbox) — no real money moved.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {!creditConfirmed && (
              <button
                type="button"
                disabled={checkingCredits}
                onClick={() => {
                  setCheckingCredits(true);
                  setCreditNotice("Checking with Bachs…");
                  setCreditTimedOut(false);
                  setCreditPollCycle((c) => c + 1);
                  void (async () => {
                    if (pending) {
                      const result = await reconcileCreditPurchase(pending);
                      if (result.status !== "paid" && isClearableCreditVerdict(result.status)) {
                        clearPendingCreditPurchase();
                        setPending(null);
                      }
                      setCreditNotice(creditCheckMessage(result.status, pending.credits));
                    } else {
                      setCreditNotice("No pending checkout to check in this browser. Your balance above is the live server balance.");
                    }
                    await refreshXCredits();
                    setCheckingCredits(false);
                  })();
                }}
                className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
              >
                {checkingCredits ? "Checking…" : "Check again"}
              </button>
            )}
            <Link
              href="/billing#x-credits"
              className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/5"
            >
              View credits in Billing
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
