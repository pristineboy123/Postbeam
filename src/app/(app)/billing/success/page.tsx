"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { periodPrice, planInfo, type BillingPeriod, type PlanId } from "@/lib/plan";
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
import { useCurrency } from "@/lib/currency";

interface BillingStatus {
  signedIn?: boolean;
  plan?: string;
  period?: string;
  subscriptionStatus?: string | null;
  subscriptionAmount?: number | null;
  prepaidPlan?: string | null;
  prepaidUntil?: string | null;
  environment?: string | null;
  provider?: string | null;
  paystackEnvironment?: string | null;
  currentPeriodEnd?: string | null;
  payments?: { kind: string; status: string; amountUsd?: number; plan: string | null; paidAt: string }[];
}

type Tone = "success" | "confirming" | "problem";

function money(n: number) {
  return `$${n.toFixed(2)}`;
}

/** Picked mockup (30 Dec): centred dark card, big status disc, receipt rows,
 *  red primary action. Adapts to light theme; full-width on phones. */
function SuccessShell(props: {
  tone: Tone;
  title: string;
  subtitle: string;
  badge?: string;
  rows: { label: string; value: React.ReactNode }[];
  notice?: React.ReactNode;
  sandbox?: boolean;
  children: React.ReactNode;
}) {
  const disc =
    props.tone === "success"
      ? "bg-emerald-500 shadow-[0_0_50px_rgba(16,185,129,0.45)]"
      : props.tone === "confirming"
        ? "bg-amber-500 shadow-[0_0_50px_rgba(245,158,11,0.4)]"
        : "bg-red-600 shadow-[0_0_50px_rgba(220,38,38,0.4)]";
  return (
    <div className="relative mx-auto w-full max-w-xl px-1 py-2 sm:py-8">
      <div aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-64 rounded-full bg-red-600/15 blur-3xl dark:bg-red-600/20" />
      <section className="relative rounded-3xl border border-zinc-900/10 bg-white/90 p-5 shadow-2xl shadow-zinc-900/10 backdrop-blur sm:p-8 dark:border-white/10 dark:bg-zinc-900/90 dark:shadow-black/60">
        <div className="flex flex-col items-center text-center">
          <div className={`flex h-20 w-20 items-center justify-center rounded-full text-white ring-8 ring-emerald-500/10 ${disc}`}>
            {props.tone === "success" ? (
              <svg viewBox="0 0 24 24" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
            ) : props.tone === "confirming" ? (
              <svg viewBox="0 0 24 24" className="h-9 w-9 animate-spin" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M21 12a9 9 0 1 1-6.2-8.56" /></svg>
            ) : (
              <span className="text-4xl font-bold" aria-hidden>!</span>
            )}
          </div>
          <h1 className="mt-6 text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">{props.title}</h1>
          <p className="mt-2 max-w-md text-sm leading-6 text-zinc-600 dark:text-zinc-400">{props.subtitle}</p>
          {props.badge && (
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              ✓ {props.badge}
            </span>
          )}
        </div>
        {props.rows.length > 0 && (
          <dl className="mt-7 divide-y divide-zinc-900/8 overflow-hidden rounded-2xl border border-zinc-900/10 dark:divide-white/8 dark:border-white/10">
            {props.rows.map((r) => (
              <div key={r.label} className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
                <dt className="text-sm text-zinc-500 dark:text-zinc-400">{r.label}</dt>
                <dd className="flex items-center gap-2 text-right text-sm font-semibold text-zinc-900 dark:text-white">{r.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {props.notice}
        {props.sandbox && (
          <p className="mt-4 text-center text-xs font-medium text-amber-700 dark:text-amber-300">
            Test mode — no real money moved.
          </p>
        )}
        <div className="mt-7 flex flex-col gap-3">{props.children}</div>
        <p className="mt-6 border-t border-zinc-900/10 pt-4 text-center text-xs text-zinc-500 dark:border-white/10 dark:text-zinc-400">
          Need help? <Link href="/support" className="font-semibold underline underline-offset-2">Contact support</Link>
        </p>
      </section>
      <p className="relative mt-4 text-center text-xs text-zinc-500 dark:text-zinc-500">
        Questions about your payment? <Link href="/contact" className="underline underline-offset-2">Contact support</Link>
      </p>
    </div>
  );
}

const primaryBtn = "flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-red-600/25 transition hover:bg-red-500 disabled:opacity-60";
const secondaryBtn = "flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-900/15 px-5 py-3.5 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/5";
const planMark = (
  <Image src="/postbeam-logo.jpg" alt="" width={22} height={22} className="h-[22px] w-[22px] rounded-md object-cover ring-1 ring-zinc-900/10 dark:ring-white/10" />
);

export default function BillingSuccessPage() {
  const { currency, fmt: formatMoney } = useCurrency();
  const regional = currency.code !== "USD";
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
    const packAmount = creditMode.credits ? creditMode.credits / 10 : null;
    return (
      <SuccessShell
        tone={creditConfirmed ? "success" : "confirming"}
        title={creditConfirmed ? "Payment successful" : "Confirming your credits…"}
        subtitle={
          creditConfirmed
            ? `${creditMode.credits} X credits added to your balance.`
            : "Bachs is confirming your payment. Your credits appear automatically the moment confirmation lands — this page checks live, no refresh needed."
        }
        badge={creditConfirmed ? `${creditMode.credits} credits added` : undefined}
        rows={[
          { label: "Credits", value: creditMode.credits ? `${creditMode.credits} X credits` : "—" },
          ...(packAmount ? [{ label: "Amount", value: regional ? formatMoney(packAmount) : money(packAmount) }] : []),
          { label: "New balance", value: xCredits ? `${xCredits.balance} credits` : "—" },
        ]}
        sandbox={xCredits?.environment === "sandbox"}
        notice={
          !creditConfirmed ? (
            <p role="status" className="mt-4 rounded-xl bg-amber-500/10 px-4 py-3 text-center text-sm text-amber-800 dark:text-amber-200">
              {creditNotice
                ? creditNotice
                : creditTimedOut
                  ? "Still confirming — this can take a little longer sometimes. Your credits will appear in Billing automatically when Bachs confirms; please do not pay again. If they have not appeared after a few minutes, contact support."
                  : "Waiting for payment confirmation from {providerName}…"}
            </p>
          ) : undefined
        }
      >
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
            className={primaryBtn}
          >
            {checkingCredits ? "Checking…" : "Check again"}
          </button>
        )}
        <Link href="/billing#x-credits" className={creditConfirmed ? primaryBtn : secondaryBtn}>
          View credits in Billing <span aria-hidden>→</span>
        </Link>
        <Link href="/dashboard" className={secondaryBtn}>
          Go to dashboard <span aria-hidden>→</span>
        </Link>
      </SuccessShell>
    );
  }

  const prepaid = Boolean(status?.prepaidPlan && status?.prepaidUntil);
  const paystack = status?.provider === "paystack";
  const providerName = paystack ? "Paystack" : "Bachs";
  const active =
    status?.plan && status.plan !== "free" &&
    (prepaid ||
      status.subscriptionStatus === "active" ||
      status.subscriptionStatus === "trialing" ||
      status.subscriptionStatus === "past_due");
  const planName = active ? planInfo(status.plan as PlanId).name : null;
  const signedOut = status !== null && status.signedIn === false;
  const failed = !active && !signedOut && checks > 20;
  // Real amount: latest recorded payment for this plan, else the
  // subscription amount, else the plan's period price. Never invented
  // beyond the published price when no payment row exists yet.
  const latestPayment = status?.payments?.find(
    (pay) => pay.plan === status.plan && (pay.amountUsd ?? 0) > 0,
  );
  const amount = active
    ? latestPayment?.amountUsd ??
      status?.subscriptionAmount ??
      periodPrice(planInfo(status.plan as PlanId), (status.period as BillingPeriod) ?? "monthly")
    : null;
  const nextBilling = status?.currentPeriodEnd
    ? new Date(status.currentPeriodEnd).toLocaleDateString(undefined, {
        day: "numeric", month: "short", year: "numeric",
      })
    : null;

  return (
    <SuccessShell
      tone={active ? "success" : signedOut || failed ? "problem" : "confirming"}
      title={
        active
          ? "Payment successful"
          : signedOut
            ? "Sign in to see your plan"
            : failed
              ? "Still confirming your payment"
              : "Activating your plan…"
      }
      subtitle={
        active
          ? `Your ${planName} plan is active`
          : signedOut
            ? "Your payment may already be confirmed — sign in with the account you paid with and your plan will show here."
            : failed
              ? `${providerName} has not confirmed yet. Your plan activates automatically when it does — please do not pay again. Check Billing in a few minutes, or contact support.`
              : `${providerName} is confirming your payment. This usually takes a few seconds; your plan activates automatically.`
      }
      badge={active ? `${planName} plan active` : undefined}
      rows={
        active
          ? [
              { label: "Plan", value: <>{planMark} {planName}{status?.period ? ` · ${status.period}` : ""}</> },
              ...(amount ? [{ label: "Amount", value: prepaid || regional ? formatMoney(amount) : money(amount) }] : []),
              ...(nextBilling
                ? [{ label: prepaid ? "Paid until — pay again to renew" : status?.subscriptionStatus === "past_due" ? "Current period ends" : "Next billing", value: nextBilling }]
                : []),
            ]
          : []
      }
      sandbox={paystack ? status?.paystackEnvironment === "test" : status?.environment === "sandbox"}
      notice={
        !active && !signedOut && !failed ? (
          <p role="status" className="mt-4 rounded-xl bg-amber-500/10 px-4 py-3 text-center text-sm text-amber-800 dark:text-amber-200">
            Waiting for payment confirmation from {providerName}…
          </p>
        ) : undefined
      }
    >
      <Link href="/accounts" className={primaryBtn}>
        Connect your accounts <span aria-hidden>→</span>
      </Link>
      <Link href="/dashboard" className={secondaryBtn}>
        Go to dashboard <span aria-hidden>→</span>
      </Link>
      <Link href="/billing" className="text-center text-sm font-semibold text-zinc-600 underline underline-offset-4 dark:text-zinc-300">
        View billing
      </Link>
    </SuccessShell>
  );
}
