"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import PlatformIcon from "@/components/PlatformIcon";
import {
  periodPrice,
  PLANS,
  REFERRAL_REWARDS,
  planInfo,
  recordCancelReason,
  retentionNextMonthPrice,
  yearlyMonthlyEquivalent,
  yearlyPrice,
  yearlySavings,
  type BillingPeriod,
  type PlanId,
  type PlanInfo,
} from "@/lib/plan";
import {
  useBillingPeriod,
  usePaymentsCount,
  usePlan,
  useRetentionOffer,
} from "@/lib/usePlan";
import { useProfile } from "@/lib/useProfile";
import { useToasts } from "@/components/Toasts";
import { useSession } from "@/lib/useSession";
import { grantCountdown } from "@/lib/planGrant";
import { PLATFORMS } from "@/lib/types";
import { useCurrency } from "@/lib/currency";
import { checkoutCurrencyFor } from "@/lib/currencyRates";
import CurrencySelector from "@/components/CurrencySelector";
import { FEATURES, PLAN_LIMITS, planHasFeature, planHasPlatform } from "@/lib/features";
import { platformInfo, type PlatformId } from "@/lib/types";
import {
  clearPendingCreditPurchase,
  creditCheckMessage,
  isClearableCreditVerdict,
  isPendingCreditStale,
  loadPendingCreditPurchaseState,
  purchaseConfirmed,
  reconcileCreditPurchase,
  savePendingCreditPurchase,
  useXCredits,
  type CreditReconcileResult,
  type PendingCreditPurchase,
} from "@/lib/useXCredits";
import { X_CREDITS_PENDING_POLL_MS, X_CREDITS_POLL_MS } from "@/lib/polling";

export default function BillingPage() {
  const { toast } = useToasts();
  const { currency, fmt: formatMoney, fmtPrecise: formatMoneyPrecise } = useCurrency();
  const regional = checkoutCurrencyFor(currency.code) !== "USD";
  const usdFallback = !regional && currency.code !== "USD";
  const profile = useProfile();
  const currentPlanId = usePlan();
  const currentPeriod = useBillingPeriod();
  const retentionOffer = useRetentionOffer();
  const paymentsCount = usePaymentsCount();
  const current = planInfo(currentPlanId);
  const session = useSession();
  const isOwner = session?.isOwner === true;
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  const [checkoutPlan, setCheckoutPlan] = useState<PlanInfo | null>(null);
  const [notice, setNotice] = useState("");
  const [lockedPlatform, setLockedPlatform] = useState<PlatformId | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("period") === "yearly") setPeriod("yearly");
    const locked = params.get("locked");
    if (locked === "youtube" || locked === "tiktok" || locked === "instagram" || locked === "facebook" || locked === "linkedin") {
      setLockedPlatform(locked);
    }
  }, []);
  const [cancelStep, setCancelStep] = useState<
    null | "reason" | "retention" | "confirm"
  >(null);
  const [cancelReason, setCancelReason] = useState({ reason: "", detail: "" });
  const [busy, setBusy] = useState(false);
  const [billing, setBilling] = useState<{
    configured: boolean;
    environment: string | null;
    paystackConfigured?: boolean;
    paystackEnvironment?: string | null;
    provider?: string | null;
    retentionEligible: boolean;
    cancelAtPeriodEnd: boolean;
    subscriptionStatus: string | null;
    currentPeriodEnd: string | null;
    payments: Array<{
      id: string; kind: string; status: string; amount: number;
      currency: string; amountUsd?: number; plan: string | null; period: string | null;
      environment: string; paidAt: string;
    }>;
  } | null>(null);
  const [referral, setReferral] = useState<{ link: string | null; invitedCount: number; earnedCount: number } | null>(null);
  const [buyingCredits, setBuyingCredits] = useState<number | null>(null);
  const [pendingPurchase, setPendingPurchase] = useState<PendingCreditPurchase | null>(null);
  const [checkingCredits, setCheckingCredits] = useState(false);
  const [creditNotice, setCreditNotice] = useState("");
  // Live balance/history: gentle polling while visible + refresh on
  // focus/return; faster while a checkout grant is being confirmed.
  const { xCredits, refreshXCredits } = useXCredits(pendingPurchase ? X_CREDITS_PENDING_POLL_MS : X_CREDITS_POLL_MS);
  useEffect(() => {
    const { pending, stale } = loadPendingCreditPurchaseState();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is browser-only
    setPendingPurchase(pending);
    if (stale) setCreditNotice(creditCheckMessage("stale", stale.credits));
  }, []);
  // Every verdict gets visible feedback; clearable verdicts remove the
  // banner and leave the explanation behind as a notice.
  function applyCreditVerdict(pending: PendingCreditPurchase, result: CreditReconcileResult) {
    if (isClearableCreditVerdict(result.status)) {
      clearPendingCreditPurchase();
      setPendingPurchase(null);
      setCreditNotice(creditCheckMessage(result.status, pending.credits));
    } else {
      setCreditNotice(creditCheckMessage(result.status, pending.credits));
    }
    void refreshXCredits();
  }
  async function checkPendingCredits() {
    if (!pendingPurchase || checkingCredits) return;
    setCheckingCredits(true);
    setCreditNotice("Checking with Bachs…");
    try {
      applyCreditVerdict(pendingPurchase, await reconcileCreditPurchase(pendingPurchase));
    } finally {
      setCheckingCredits(false);
    }
  }
  useEffect(() => {
    if (!pendingPurchase) return;
    let cancelled = false;
    void reconcileCreditPurchase(pendingPurchase).then((result) => {
      if (!cancelled) applyCreditVerdict(pendingPurchase, result);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per pending purchase
  }, [pendingPurchase?.checkoutId, pendingPurchase?.startedAt]);
  // A banner left open past its lifetime, or created in sandbox before
  // payments went live, clears itself with a message.
  useEffect(() => {
    if (!pendingPurchase) return;
    const clearStale = () => {
      const envMismatch =
        pendingPurchase.environment &&
        xCredits?.environment &&
        pendingPurchase.environment !== xCredits.environment;
      if (isPendingCreditStale(pendingPurchase) || envMismatch) {
        clearPendingCreditPurchase();
        setPendingPurchase(null);
        setCreditNotice(creditCheckMessage("stale", pendingPurchase.credits));
      }
    };
    clearStale();
    const timer = setInterval(clearStale, 30_000);
    return () => clearInterval(timer);
  }, [pendingPurchase, xCredits?.environment]);
  useEffect(() => {
    if (pendingPurchase && purchaseConfirmed(xCredits, pendingPurchase)) {
      clearPendingCreditPurchase();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to the server ledger confirming the purchase
      setPendingPurchase(null);
      toast(`${pendingPurchase.credits} X credits added — new balance ${xCredits?.balance ?? ""}`.trim());
    }
  }, [pendingPurchase, xCredits, toast]);
  async function buyCredits(credits: number) {
    setBuyingCredits(credits);
    try {
      const res = await fetch("/api/credits/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credits, currency: currency.code }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        checkoutUrl?: string; error?: string; creditReference?: string; checkoutId?: string;
      };
      if (!res.ok || !data.checkoutUrl) throw new Error(data.error ?? "Checkout could not be started.");
      // Remember this exact purchase so the return page and Billing can
      // confirm the webhook grant in the ledger — never guessed client-side.
      savePendingCreditPurchase({
        credits,
        reference: data.creditReference ?? null,
        checkoutId: data.checkoutId ?? null,
        balanceBefore: xCredits?.balance ?? null,
        startedAt: Date.now(),
        environment: xCredits?.environment ?? billing?.environment ?? null,
      });
      window.location.href = data.checkoutUrl;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Checkout could not be started.", "error");
      setBuyingCredits(null);
    }
  }
  useEffect(() => {
    fetch("/api/referrals", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (data) setReferral(data); })
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    fetch("/api/billing/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (data) setBilling(data); })
      .catch(() => undefined);
  }, []);

  const paidPlanId = (session?.paidPlan && session.paidPlan !== "free" ? session.paidPlan : "free") as PlanId;
  const hasPaidPlan = paidPlanId !== "free";
  const isPaid = hasPaidPlan;
  const grantedUntil = session?.planSource === "granted" ? session.grantUntil : null;
  const prepaidUntil = session?.planSource === "prepaid" ? session.prepaidUntil : null;
  const planUntilLabel = session?.planUntil
    ? new Date(session.planUntil).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
    : null;
  const showRetention = billing?.retentionEligible === true && !retentionOffer;

  function startCancel() {
    setCancelStep("reason");
  }

  function submitReason(reason: string, detail: string) {
    recordCancelReason(reason, detail);
    setCancelReason({ reason, detail });
    toast("Thanks for the feedback");
    setCancelStep(showRetention ? "retention" : "confirm");
  }

  async function acceptRetention() {
    setBusy(true);
    try {
      const res = await fetch("/api/billing/retention", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "The offer could not be applied.");
      setCancelStep(null);
      toast("Staying on Starter — 40% off your next month ($4.80)");
      setNotice(
        "Offer applied: your next Starter bill is $4.80 instead of $8 (40% off), then back to $8/month. Cancel anytime after.",
      );
      setBilling((b) => (b ? { ...b, retentionEligible: false } : b));
    } catch (e) {
      toast(e instanceof Error ? e.message : "The offer could not be applied.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancel() {
    const was = current.name;
    setBusy(true);
    try {
      const res = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cancelReason),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string; immediate?: boolean; currentPeriodEnd?: string | null;
      };
      if (!res.ok) throw new Error(data.error ?? "Cancellation failed.");
      setCancelStep(null);
      if (data.immediate) {
        toast(`${was} cancelled — now on Free`);
        setNotice(`Your ${was} plan is cancelled and you are back on Free.`);
        setTimeout(() => window.location.reload(), 800);
      } else {
        const until = data.currentPeriodEnd
          ? new Date(data.currentPeriodEnd).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
          : "the end of your paid period";
        toast(`${was} will not renew`);
        setNotice(
          `Your ${was} subscription is cancelled and will not renew. You keep ${was} until ${until}, then move to Free. No further charge will be made.`,
        );
        setBilling((b) => (b ? { ...b, cancelAtPeriodEnd: true } : b));
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Cancellation failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  const referralLink = referral?.link ?? "Sign in to get your referral link";

  async function copyReferralLink() {
    try {
      await navigator.clipboard.writeText(referralLink);
      toast("Referral link copied");
    } catch {
      toast("Could not copy — your browser blocked it", "error");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Choose your plan"
          subtitle="Beam to more platforms as you grow. Cancel anytime. Prices show in your region's currency — change it anytime."
        />
        <CurrencySelector />
      </div>

      {billing?.environment === "sandbox" && (
        <p role="status" className="mb-6 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-800 dark:text-amber-200">
          🧪 Payments are in test mode (Bachs sandbox) — checkout works with
          test cards and no real money moves yet.
        </p>
      )}
      {billing?.paystackEnvironment === "test" && currency.code === "NGN" && (
        <p role="status" className="mb-6 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-800 dark:text-amber-200">
          🧪 Paystack Nigeria payments are in test mode while the business
          is being approved — checkout works with Paystack test cards and
          no real money moves yet. Bachs one-time naira payment is live.
        </p>
      )}
      {billing && !billing.configured && (
        <p role="status" className="mb-6 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-800 dark:text-amber-200">
          Payments are not configured yet, so paid plans cannot be bought
          right now. Free (YouTube) works as normal.
        </p>
      )}
      {lockedPlatform && (
        <p role="status" className="mb-6 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-800 dark:text-amber-200">
          🔒 {platformInfo(lockedPlatform).name} is not on your {current.name} plan. Upgrade below to connect and post there — your existing connections stay saved.
        </p>
      )}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-600/25 bg-red-600/[0.06] p-5">
        <div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Your current plan</p>
          <p className="mt-0.5 text-lg font-semibold text-zinc-900 dark:text-white">
            {isOwner ? "Owner — all plans unlocked" : current.name}
            <span className="ml-2 text-sm font-normal text-zinc-500">
              {isOwner
                ? "Every platform and Pro feature, free for the creator account"
                : session?.planSource === "granted"
                  ? grantedUntil
                    ? `Included until ${planUntilLabel} (${grantCountdown(grantedUntil)}) — no charge for this plan`
                    : "Included for you — no charge for this plan"
                  : session?.planSource === "prepaid" && planUntilLabel
                    ? `Paid until ${planUntilLabel} — pay again to renew, no auto-renewal`
                    : session?.planSource === "referral" && planUntilLabel
                    ? `Free referral reward until ${planUntilLabel}`
                    : current.pricePerMonth === 0
                  ? `${formatMoney(0)} / month`
                  : currentPeriod === "yearly"
                    ? `${formatMoney(yearlyPrice(current))} / year (${formatMoney(yearlyMonthlyEquivalent(current))}/month, billed yearly)`
                    : `${formatMoney(current.pricePerMonth)} / month`}
            </span>
          </p>
        </div>
        <PlanPlatformLogos plan={current} size={28} />
      </div>

      {retentionOffer && (
        <p
          role="status"
          className="mb-6 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-800 dark:text-emerald-200"
        >
          🎉 Retention offer applied: <strong>40% off your next Starter
          bill — {formatMoney(retentionNextMonthPrice(current))} instead
          of {formatMoney(current.pricePerMonth)}</strong>, then back to{" "}
          {formatMoney(current.pricePerMonth)}/month. Cancel anytime
          after.
        </p>
      )}

      {isPaid && (
        <section className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-5 dark:border-white/10 dark:bg-white/[0.03]">
          <div>
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              Manage subscription
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {planInfo(paidPlanId).name} · {currentPeriod} billing
              {billing?.provider === "paystack"
                ? " · Paystack auto-renew in naira"
                : billing?.provider === "bachs"
                  ? " · Bachs"
                  : ""}
              . Cancel anytime — you keep the plan until the end of the
              paid period.
            </p>
            {billing?.cancelAtPeriodEnd && (
              <p className="mt-3 text-xs font-medium leading-relaxed text-amber-700 dark:text-amber-300">
                Cancellation scheduled — you keep {planInfo(paidPlanId).name} until{" "}
                {billing.currentPeriodEnd
                  ? new Date(billing.currentPeriodEnd).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
                  : "the end of the paid period"}
                , then move to Free. No further charge will be made.
              </p>
            )}
            {billing?.subscriptionStatus === "past_due" && (
              <p className="mt-3 text-xs font-medium leading-relaxed text-red-600 dark:text-red-400">
                Your last renewal payment failed.{" "}
                {billing?.provider === "paystack"
                  ? "Update your card with the button below so the next renewal goes through — your plan stays active until the end of the paid period."
                  : "Bachs is retrying and has emailed you a link to update your card — your plan stays active while it retries."}
              </p>
            )}
            {currentPlanId === "basic" && currentPeriod === "monthly" && !billing?.retentionEligible && (
              <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                Paid {paymentsCount} {paymentsCount === 1 ? "invoice" : "invoices"} so far.
                The 40% stay offer appears only after both the $1 first
                month and $8 second month are really paid.
              </p>
            )}
          </div>
          {billing?.provider === "paystack" && (
            <button
              type="button"
              onClick={() => {
                void fetch("/api/billing/manage", { method: "POST" })
                  .then(async (res) => {
                    const data = (await res.json().catch(() => ({}))) as { manageUrl?: string; error?: string };
                    if (res.ok && data.manageUrl) window.location.href = data.manageUrl;
                    else toast(data.error ?? "Could not open Paystack subscription management.", "error");
                  })
                  .catch(() => toast("Could not open Paystack subscription management.", "error"));
              }}
              className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/5"
            >
              Update card on Paystack
            </button>
          )}
          <button
            type="button"
            onClick={startCancel}
            disabled={billing?.cancelAtPeriodEnd}
            className="rounded-xl border border-red-600/40 px-5 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-600/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
          >
            {billing?.cancelAtPeriodEnd ? "Cancellation scheduled" : "Cancel subscription"}
          </button>
        </section>
      )}

      {notice && (
        <p
          role="status"
          className="mb-6 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-800 dark:text-emerald-200"
        >
          {notice}
        </p>
      )}

      <div className="mb-8 flex justify-center">
        <div
          role="group"
          aria-label="Billing period"
          className="relative grid grid-cols-2 rounded-full border border-zinc-900/10 bg-zinc-900/[0.04] p-1 dark:border-white/10 dark:bg-white/[0.04]"
        >
          <span
            aria-hidden
            className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-red-600 transition-transform duration-300 ${
              period === "yearly" ? "translate-x-full" : "translate-x-0"
            }`}
          />
          {(["monthly", "yearly"] as BillingPeriod[]).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={period === option}
              onClick={() => setPeriod(option)}
              className={`relative z-10 rounded-full px-5 py-2 text-sm font-semibold capitalize transition-colors ${
                period === option
                  ? "text-white"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
              }`}
            >
              {option}
              {option === "yearly" && (
                <span
                  className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    period === "yearly"
                      ? "bg-white/20 text-white"
                      : "bg-emerald-400/15 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  Save 40%
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {PLANS.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            period={period}
            isCurrent={plan.id === currentPlanId && period === currentPeriod && !prepaidUntil}
            actionLabel={
              prepaidUntil && plan.id === currentPlanId
                ? `Renew ${plan.name} — extend`
                : undefined
            }
            onUpgrade={() =>
              plan.id === "free" && prepaidUntil
                ? setNotice(`Your ${current.name} plan is paid until ${planUntilLabel}. It ends by itself then — nothing to cancel, and no further charge will be made.`)
                : plan.id === "free" && isPaid
                  ? startCancel()
                  : setCheckoutPlan(plan)
            }
          />
        ))}
      </section>

      <p className="mt-4 text-center text-xs text-zinc-500">
        {currency.code === "NGN" && billing?.paystackConfigured
          ? "Nigeria: pay by Nigerian card with Paystack and your plan auto-renews in naira (Starter ₦1,600 first month, then ₦12,400/month), or choose Bachs one-time by card, bank transfer or OPay and pay again to renew. "
          : regional
          ? `Pay in ${currency.label} by ${currency.methods} — exactly the ${currency.code} price shown. Regional payments cover one month or one year and do not auto-renew; pay again in Billing to renew. `
          : usdFallback
            ? `Bachs does not collect ${currency.label} yet, so checkout is in USD by card (auto-renews) and ${currency.code} prices are approximate conversions. `
            : "Prices convert automatically to your region's currency — change it with the selector above. USD subscriptions auto-renew by card. "}
        Yearly saves 40%, billed once a year. X and LinkedIn are coming
        soon and will be included in Pro at launch.
      </p>

      <section className="mt-10 overflow-x-auto rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
        <h2 className="font-semibold text-zinc-900 dark:text-white">Compare plans</h2>
        <table className="mt-4 w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-zinc-500">
              <th className="py-2 pr-4 font-medium">Platform</th>
              {PLANS.map((plan) => (
                <th key={plan.id} className="px-4 py-2 text-center font-medium">
                  {plan.name}
                  {plan.id === currentPlanId && (
                    <span className="block text-xs font-semibold text-red-600 dark:text-red-400">Your plan</span>
                  )}
                  <span className="block text-xs font-normal">
                    {plan.pricePerMonth === 0
                      ? `${formatMoney(0)}/mo`
                      : period === "yearly"
                        ? `${formatMoney(yearlyPrice(plan))}/year`
                        : `${formatMoney(plan.pricePerMonth)}/mo`}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PLATFORMS.map((platform) => (
              <tr
                key={platform.id}
                className="border-t border-zinc-900/10 dark:border-white/10"
              >
                <td className="py-3 pr-4">
                  <span className="flex items-center gap-2.5 font-medium text-zinc-900 dark:text-white">
                    <PlatformIcon id={platform.id} size={24} />
                    {platform.name}
                    {platform.comingSoon && (
                      <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        Coming soon
                      </span>
                    )}
                  </span>
                </td>
                {PLANS.map((plan) => (
                  <td key={plan.id} className="px-4 py-3 text-center">
                    {platform.comingSoon ? (
                      plan.id === "professional" ? (
                        <span className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                          <PlatformIcon id={platform.id} size={18} />
                          Included at launch
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          Coming soon
                        </span>
                      )
                    ) : planHasPlatform(plan.id, platform.id) ? (
                      <span aria-label="Included" className="text-emerald-500">
                        ✓
                      </span>
                    ) : (
                      <span aria-label="Not included" className="text-zinc-400">
                        —
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {FEATURES.map((feature) => (
              <tr key={feature.id} className="border-t border-zinc-900/10 dark:border-white/10">
                <td className="py-3 pr-4 font-medium text-zinc-900 dark:text-white">{feature.label}</td>
                {PLANS.map((plan) => (
                  <td key={plan.id} className="px-4 py-3 text-center">
                    {planHasFeature(plan.id, feature.id) ? (
                      <span aria-label="Included" className="text-emerald-500">✓</span>
                    ) : (
                      <span aria-label="Not included" className="text-zinc-400">🔒</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-zinc-900/10 dark:border-white/10">
              <td className="py-3 pr-4 font-medium text-zinc-900 dark:text-white">Scheduled posts / month</td>
              {PLANS.map((plan) => (
                <td key={plan.id} className="px-4 py-3 text-center text-zinc-700 dark:text-zinc-300">
                  {PLAN_LIMITS[plan.id].scheduledPerMonth === Infinity ? "Unlimited" : PLAN_LIMITS[plan.id].scheduledPerMonth}
                </td>
              ))}
            </tr>
            <tr className="border-t border-zinc-900/10 dark:border-white/10">
              <td className="py-3 pr-4 font-medium text-zinc-900 dark:text-white">Connected accounts</td>
              {PLANS.map((plan) => (
                <td key={plan.id} className="px-4 py-3 text-center text-zinc-700 dark:text-zinc-300">
                  {PLAN_LIMITS[plan.id].connectedAccounts === Infinity ? "Unlimited" : PLAN_LIMITS[plan.id].connectedAccounts}
                </td>
              ))}
            </tr>
            <tr className="border-t border-zinc-900/10 dark:border-white/10">
              <td className="py-3 pr-4 font-medium text-zinc-900 dark:text-white">𝕏 credits included</td>
              {PLANS.map((plan) => (
                <td key={plan.id} className="px-4 py-3 text-center text-zinc-700 dark:text-zinc-300">
                  {plan.id === "professional" ? (
                    <span className="font-medium text-emerald-600 dark:text-emerald-400">150 free / 30 days</span>
                  ) : (
                    <span aria-label="Not included" className="text-zinc-400">—</span>
                  )}
                </td>
              ))}
            </tr>
            <tr className="border-t border-zinc-900/10 dark:border-white/10">
              <td className="py-3 pr-4 font-medium text-zinc-900 dark:text-white">Buy extra 𝕏 credits</td>
              {PLANS.map((plan) => (
                <td key={plan.id} className="px-4 py-3 text-center text-zinc-700 dark:text-zinc-300">
                  {plan.id === "professional" ? (
                    <span className="text-xs leading-relaxed">
                      100 · {formatMoney(10)}<br />
                      200 · {formatMoney(20)}<br />
                      500 · {formatMoney(50)}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-zinc-500">Pro only</span>
                  )}
                </td>
              ))}
            </tr>
            <tr className="border-t border-zinc-900/10 dark:border-white/10">
              <td className="py-3 pr-4 font-medium text-zinc-900 dark:text-white">Custom thumbnail</td>
              {PLANS.map((plan) => (
                <td key={plan.id} className="px-4 py-3 text-center">
                  <span aria-label="Included" className="text-emerald-500">✓</span>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">
          One X post uses 5 credits, so Pro&apos;s 150 free credits cover 30 X posts every 30 days.
          Extra packs are 5 credits for {formatMoney(0.5)} with a 100-credit minimum, Pro only — add them in the 𝕏 credits section below.
          X posting itself is coming soon; credits are ready in your balance for launch.
          Facebook: Page posting is automatic; profile posting is manual share because Meta does not allow apps to auto-post personal profiles.
        </p>
      </section>

      <section id="x-credits" className="mt-6 w-full scroll-mt-6 rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-5 dark:border-white/10 dark:bg-white/[0.03]" aria-label="X credits">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-zinc-900 dark:text-white">𝕏 credits — Pro only</h2>
            <p className="mt-1 max-w-xl text-sm text-zinc-600 dark:text-zinc-400">
              One X post uses <strong>5 credits</strong>. Pro includes <strong>150 free credits every 30 days</strong> (30 X posts).
              Add more anytime: 5 credits for $0.50, minimum 100 credits.
            </p>
          </div>
          <div className="text-right">
            <p className="text-sm text-zinc-500">Credit balance</p>
            <p className="text-3xl font-semibold text-zinc-900 dark:text-white">{xCredits ? xCredits.balance : "—"}</p>
            {xCredits?.freeUntil && (
              <p className="text-xs text-zinc-500">Next 150 free after {new Date(xCredits.freeUntil).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</p>
            )}
          </div>
        </div>
        {pendingPurchase && (
          <p role="status" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-800 dark:text-amber-200">
            ⏳ Confirming your {pendingPurchase.credits}-credit purchase with Bachs…
            Your balance updates here automatically the moment it lands — no refresh needed, and please do not pay again.{" "}
            <button type="button" disabled={checkingCredits} className="font-semibold underline disabled:opacity-60" onClick={() => void checkPendingCredits()}>{checkingCredits ? "Checking…" : "Check now"}</button>{" "}
            <button type="button" disabled={checkingCredits} className="underline disabled:opacity-60" onClick={() => { clearPendingCreditPurchase(); setPendingPurchase(null); setCreditNotice("Pending notice dismissed. Your credit balance is unchanged — if a real payment confirms later, the credits will still appear here automatically."); }}>Dismiss</button>
          </p>
        )}
        {creditNotice && (
          <p role="status" className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">
            {creditNotice}{" "}
            <button type="button" className="underline" onClick={() => setCreditNotice("")}>OK</button>
          </p>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[{ credits: 100, price: 10 }, { credits: 200, price: 20 }, { credits: 500, price: 50 }].map((pack) => (
            <div key={pack.credits} className="rounded-xl border border-zinc-900/10 p-4 dark:border-white/10">
              <p className="text-lg font-semibold text-zinc-900 dark:text-white">{pack.credits} credits</p>
              <p className="text-sm text-zinc-500">{pack.credits / 5} X posts · {formatMoney(pack.price)}</p>
              <button type="button" disabled={!xCredits?.isPro || buyingCredits !== null}
                onClick={() => void buyCredits(pack.credits)}
                className="mt-3 w-full rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40">
                {buyingCredits === pack.credits ? "Opening checkout…" : xCredits?.isPro ? `Add ${pack.credits} credits` : "Pro only"}
              </button>
            </div>
          ))}
        </div>
        {!xCredits?.isPro && (
          <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">Upgrade to Pro above to use X credits and get 150 free every 30 days.</p>
        )}
        <h3 className="mt-5 text-sm font-semibold text-zinc-900 dark:text-white">Credit purchases &amp; activity</h3>
        {xCredits && xCredits.history.length > 0 ? (
          <ul className="mt-2 divide-y divide-zinc-900/5 text-sm dark:divide-white/5">
            {xCredits.history.map((h) => (
              <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="text-zinc-600 dark:text-zinc-400">
                  {h.kind === "purchase" ? "Credit purchase" : h.kind === "pro_free" ? "Pro free credits" : h.kind === "x_post" ? "X post" : h.kind === "admin_adjustment" ? "Postbeam adjustment" : h.kind}
                  {" · "}{new Date(h.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
                  {h.amountUsd ? ` · ${formatMoneyPrecise(h.amountUsd)}` : ""}
                </span>
                <span className={h.delta >= 0 ? "font-medium text-emerald-600 dark:text-emerald-400" : "font-medium text-zinc-700 dark:text-zinc-300"}>
                  {h.delta >= 0 ? "+" : ""}{h.delta} credits
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-zinc-500">No credit activity yet.</p>
        )}
      </section>
      <section className="mt-6 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              🎁 Invite a creator, earn a free month
            </h2>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Share your link. When a friend signs up through it and
              subscribes to the Creator or Pro plan, you earn
              1 month free — the plan one tier below theirs:
            </p>
          </div>
          <span className="rounded-full border border-zinc-400/25 bg-zinc-400/10 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Referrals: {referral?.invitedCount ?? 0} invited · {referral?.earnedCount ?? 0} earned
          </span>
        </div>
        <div className="mt-4 overflow-hidden rounded-xl border border-zinc-900/10 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-zinc-900/[0.04] text-xs uppercase tracking-wide text-zinc-500 dark:bg-white/[0.04] dark:text-zinc-400">
                <th className="px-4 py-2.5 font-semibold">Your friend subscribes</th>
                <th className="px-4 py-2.5 font-semibold">You get free for 1 month</th>
              </tr>
            </thead>
            <tbody>
              {REFERRAL_REWARDS.map(({ friendPlan, rewardPlan }) => {
                const friend = planInfo(friendPlan);
                const reward = planInfo(rewardPlan);
                return (
                  <tr
                    key={friendPlan}
                    className="border-t border-zinc-900/5 text-zinc-700 dark:border-white/5 dark:text-zinc-300"
                  >
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-zinc-900 dark:text-white">
                        {friend.name} plan
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {reward.name} plan free
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <input
            readOnly
            value={referralLink}
            aria-label="Your referral link"
            onFocus={(e) => e.target.select()}
            className="min-w-0 flex-1 rounded-xl border border-zinc-900/10 bg-white px-4 py-2.5 text-sm text-zinc-900 outline-none dark:border-white/10 dark:bg-zinc-900 dark:text-white"
          />
          <button
            type="button"
            onClick={copyReferralLink}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
          >
            Copy link
          </button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">
          Terms: You earn the free month once per friend, on their first subscription. Renewals don&apos;t earn another reward — invite more creators to earn more. Your free month is
          earned at the reward tier shown above. One free month at
          a time: even if 10 friends subscribe in the same month,
          you earn one reward month — extra invites during an
          active reward month don&apos;t bank or stack extra months.
          After it ends, a new friend&apos;s first subscription can
          earn you another. Many friends? The highest friend plan sets your reward. See who you invited and what you earned on the Referrals page.
        </p>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
        <h2 className="font-semibold text-zinc-900 dark:text-white">Billing history</h2>
        {billing && billing.payments.length > 0 ? (
          <ul className="mt-3 divide-y divide-zinc-900/5 text-sm dark:divide-white/5">
            {billing.payments.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-zinc-700 dark:text-zinc-300">
                  {payment.kind === "refund" ? "Refund" : payment.kind === "x_credits" ? "X credits" : "Invoice"}
                  {payment.plan ? ` · ${planInfo(payment.plan as PlanId).name}` : ""}
                  {payment.period ? ` (${payment.period})` : ""}
                  <span className="ml-2 text-xs text-zinc-500">
                    {new Date(payment.paidAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                  {payment.environment === "sandbox" && (
                    <span className="ml-2 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">test</span>
                  )}
                </span>
                <span className={payment.status === "paid" ? "font-semibold text-emerald-600 dark:text-emerald-400" : payment.status === "refund" ? "font-semibold text-zinc-500" : "font-semibold text-red-600 dark:text-red-400"}>
                  {payment.kind === "refund" ? "−" : ""}{formatMoneyPrecise(payment.amountUsd ?? payment.amount)}
                  {payment.status === "failed" ? " · failed" : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            No payments yet. Your Bachs invoices and receipts will appear here.
          </p>
        )}
      </section>

      {cancelStep === "reason" && (
        <CancelReasonModal
          plan={current}
          onSubmit={submitReason}
          onClose={() => setCancelStep(null)}
        />
      )}
      {cancelStep === "retention" && (
        <RetentionModal
          busy={busy}
          plan={current}
          onAccept={() => void acceptRetention()}
          onDecline={() => setCancelStep("confirm")}
          onClose={() => setCancelStep(null)}
        />
      )}
      {cancelStep === "confirm" && (
        <CancelConfirmModal
          busy={busy}
          plan={current}
          period={currentPeriod}
          onConfirm={() => void confirmCancel()}
          onClose={() => setCancelStep(null)}
        />
      )}

      {checkoutPlan && (
        <CheckoutModal
          plan={checkoutPlan}
          period={period}
          configured={billing?.configured ?? null}
          environment={billing?.environment ?? null}
          paystackConfigured={billing?.paystackConfigured === true}
          paystackEnvironment={billing?.paystackEnvironment ?? null}
          prepaidActive={Boolean(prepaidUntil)}
          signedIn={session?.signedIn === true}
          onClose={() => setCheckoutPlan(null)}
        />
      )}
    </div>
  );
}

function PlanPlatformLogos({ plan, size }: { plan: PlanInfo; size: number }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {plan.platforms.map((id) => (
        <PlatformIcon key={id} id={id} size={size} />
      ))}
      {plan.comingSoonPlatforms?.map((id) => (
        <span key={id} className="relative inline-flex" title="Coming soon">
          <PlatformIcon id={id} size={size} className="opacity-80" />
          <span className="absolute -right-2 -top-2 z-10 whitespace-nowrap rounded-full bg-amber-400 px-1.5 py-px text-[9px] font-bold leading-tight text-zinc-900 shadow">
            Coming soon
          </span>
        </span>
      ))}
    </div>
  );
}

function PlanCard({
  plan,
  period,
  isCurrent,
  onUpgrade,
  actionLabel,
}: {
  plan: PlanInfo;
  period: BillingPeriod;
  isCurrent: boolean;
  onUpgrade: () => void;
  actionLabel?: string;
}) {
  const { fmt: formatMoney } = useCurrency();
  const featured = plan.id === "creator";
  const featuredYearly = featured && period === "yearly";
  return (
    <article
      className={`relative flex flex-col rounded-3xl border p-6 ${
        featuredYearly
          ? "border-red-500 bg-red-600/[0.07] shadow-[0_0_55px_rgba(225,29,46,0.22)] ring-2 ring-red-600/40 xl:-translate-y-2"
          : featured
            ? "border-red-600/50 bg-red-600/[0.05] shadow-[0_0_40px_rgba(225,29,46,0.12)]"
            : "border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03]"
      }`}
    >
      {plan.badge && (
        <span
          className={`absolute left-6 rounded-full bg-red-600 font-semibold text-white ${
            featuredYearly
              ? "-top-4 px-4 py-1.5 text-sm shadow-lg shadow-red-600/40"
              : "-top-3 px-3 py-1 text-xs"
          }`}
        >
          {featured ? "★ " : ""}
          {plan.badge}
          {featuredYearly ? " · best yearly value" : ""}
        </span>
      )}
      <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">{plan.name}</h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{plan.tagline}</p>

      <div className="mt-5">
        {plan.pricePerMonth === 0 ? (
          <p className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-zinc-900 dark:text-white">
              {formatMoney(0)}
            </span>
            <span className="text-sm text-zinc-500">/ month</span>
          </p>
        ) : period === "yearly" ? (
          <>
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="text-4xl font-extrabold text-zinc-900 dark:text-white">
                {formatMoney(yearlyPrice(plan))}
              </span>
              <span className="text-sm text-zinc-500">/ year</span>
            </p>
            <p className="mt-1 text-sm text-zinc-500">
              {formatMoney(yearlyMonthlyEquivalent(plan))}/month, billed
              yearly
            </p>
            <span className="mt-2 inline-block rounded-full bg-emerald-400/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Save 40% — you save {formatMoney(yearlySavings(plan))}/year
            </span>
          </>
        ) : plan.firstMonthPrice !== undefined ? (
          <>
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="text-4xl font-extrabold text-zinc-900 dark:text-white">
                {formatMoney(plan.firstMonthPrice)}
              </span>
              <span className="text-sm text-zinc-500">
                first month, then {formatMoney(plan.pricePerMonth)}/month
              </span>
            </p>
            <span className="mt-2 inline-block rounded-full bg-emerald-400/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              First-timer offer: {formatMoney(plan.firstMonthPrice)} first month
            </span>
          </>
        ) : (
          <p className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-zinc-900 dark:text-white">
              {formatMoney(plan.pricePerMonth)}
            </span>
            <span className="text-sm text-zinc-500">/ month</span>
          </p>
        )}
      </div>

      <div className="mt-5">
        <PlanPlatformLogos plan={plan} size={30} />
      </div>

      <ul className="mt-5 flex-1 space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
        {plan.features.map((feature) => (
          <li key={feature} className="flex gap-2">
            <span aria-hidden className="text-emerald-500">
              ✓
            </span>
            {feature}
          </li>
        ))}
      </ul>

      {isCurrent ? (
        <button
          type="button"
          disabled
          className="mt-6 w-full cursor-default rounded-xl border border-zinc-900/15 dark:border-white/15 px-5 py-3 text-sm font-semibold text-zinc-500"
        >
          Current plan
        </button>
      ) : plan.id === "free" ? (
        <button
          type="button"
          onClick={onUpgrade}
          className="mt-6 w-full rounded-xl border border-zinc-900/15 dark:border-white/15 px-5 py-3 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-900/5 dark:text-zinc-100 dark:hover:bg-white/5"
        >
          Switch to Free
        </button>
      ) : (
        <button
          type="button"
          onClick={onUpgrade}
          className="mt-6 w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500"
        >
          {actionLabel ??
            `Upgrade to ${plan.name}${
              period === "monthly" && plan.firstMonthPrice !== undefined
                ? ` — ${formatMoney(plan.firstMonthPrice)} first month`
                : ""
            }`}
        </button>
      )}
    </article>
  );
}

function CheckoutModal({
  plan,
  period,
  configured,
  environment,
  paystackConfigured,
  paystackEnvironment,
  prepaidActive,
  signedIn,
  onClose,
}: {
  plan: PlanInfo;
  period: BillingPeriod;
  configured: boolean | null;
  environment: string | null;
  paystackConfigured: boolean;
  paystackEnvironment: string | null;
  prepaidActive: boolean;
  signedIn: boolean;
  onClose: () => void;
}) {
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const { currency: modalCurrency } = useCurrency();
  const nigeriaChoice = modalCurrency.code === "NGN" && paystackConfigured;
  // Nigeria default: Paystack auto-renew. A live prepaid pass defaults
  // to Bachs one-time, which extends it; Paystack starts after it ends.
  const [provider, setProvider] = useState<"paystack" | "bachs">(
    prepaidActive ? "bachs" : "paystack",
  );
  const usePaystack = nigeriaChoice && provider === "paystack";

  async function startCheckout() {
    if (!signedIn) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/api/auth/google/start";
      return;
    }
    setPaying(true);
    setError("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: plan.id, period, currency: currency.code, provider: nigeriaChoice ? provider : undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string; checkoutUrl?: string; switched?: boolean;
      };
      if (!res.ok) throw new Error(data.error ?? "Checkout could not be started.");
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data.switched) {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = "/billing/success";
        return;
      }
      throw new Error("Checkout could not be started. Nothing was charged.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Checkout could not be started.");
      setPaying(false);
    }
  }
  const { currency, fmt: formatMoney } = useCurrency();
  const regional = checkoutCurrencyFor(currency.code) !== "USD";
  const usdFallback = !regional && currency.code !== "USD";
  const yearly = period === "yearly" && plan.pricePerMonth > 0;
  const dueToday =
    !yearly && plan.firstMonthPrice !== undefined
      ? plan.firstMonthPrice
      : periodPrice(plan, period);
  const renewal = new Date();
  if (yearly) renewal.setFullYear(renewal.getFullYear() + 1);
  else renewal.setMonth(renewal.getMonth() + 1);
  const renewalText = renewal.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Upgrade to ${plan.name}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-zinc-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
              {plan.id === "free" ? "Switch to Free" : `Upgrade to ${plan.name}`}
            </h2>
            <p className="mt-0.5 text-sm text-zinc-500">{plan.tagline}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg px-2 py-1 text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="mt-4">
          <PlanPlatformLogos plan={plan} size={28} />
        </div>

        <dl className="mt-5 space-y-2 rounded-2xl bg-zinc-900/[0.04] p-4 text-sm dark:bg-white/[0.04]">
          {plan.pricePerMonth > 0 && (
            <div className="flex justify-between">
              <dt className="text-zinc-600 dark:text-zinc-400">Billing</dt>
              <dd className="font-medium capitalize text-zinc-900 dark:text-white">
                {period}
                {yearly && " (save 40%)"}
              </dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-zinc-600 dark:text-zinc-400">Due today</dt>
              <dd className="font-semibold text-zinc-900 dark:text-white">
              {regional ? formatMoney(dueToday) : `$${dueToday.toFixed(2)}`}
              {!yearly && plan.firstMonthPrice !== undefined && (
                <span className="ml-1 font-normal text-zinc-500">
                  (first-month offer)
                </span>
              )}
            </dd>
          </div>
          {plan.pricePerMonth > 0 && (
            <div className="flex justify-between">
              <dt className="text-zinc-600 dark:text-zinc-400">
                {usePaystack || !regional ? `Then ${formatMoney(periodPrice(plan, period))} / ${yearly ? "year" : "month"} from` : "Access until"}
              </dt>
              <dd className="font-medium text-zinc-900 dark:text-white">{renewalText}</dd>
            </div>
          )}
          {yearly && (
            <div className="flex justify-between">
              <dt className="text-zinc-600 dark:text-zinc-400">You save</dt>
              <dd className="font-semibold text-emerald-600 dark:text-emerald-400">
                {formatMoney(yearlySavings(plan))} / year (40% yearly
                discount, {formatMoney(yearlyMonthlyEquivalent(plan))}/month)
              </dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-zinc-600 dark:text-zinc-400">{regional && !usePaystack ? "Renewal" : "Cancel"}</dt>
            <dd className="font-medium text-zinc-900 dark:text-white">
              {usePaystack
                ? "Auto-renews — cancel anytime"
                : regional
                  ? "Pay again — no auto-renewal"
                  : "Anytime"}
            </dd>
          </div>
        </dl>

        {nigeriaChoice && (
          <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Payment method">
            <button
              type="button"
              role="radio"
              aria-checked={provider === "paystack"}
              onClick={() => setProvider("paystack")}
              className={`rounded-xl border p-3 text-left text-sm transition ${provider === "paystack" ? "border-red-600 bg-red-600/[0.06]" : "border-zinc-900/10 dark:border-white/10"}`}
            >
              <span className="font-semibold text-zinc-900 dark:text-white">Paystack — auto-renew</span>
              <span className="mt-0.5 block text-xs text-zinc-600 dark:text-zinc-400">
                Nigerian card, charged in naira every {yearly ? "year" : "month"} automatically. Cancel anytime in Billing.
                {prepaidActive ? " Starts after your current paid plan ends." : ""}
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={provider === "bachs"}
              onClick={() => setProvider("bachs")}
              className={`rounded-xl border p-3 text-left text-sm transition ${provider === "bachs" ? "border-red-600 bg-red-600/[0.06]" : "border-zinc-900/10 dark:border-white/10"}`}
            >
              <span className="font-semibold text-zinc-900 dark:text-white">Bachs — one-time</span>
              <span className="mt-0.5 block text-xs text-zinc-600 dark:text-zinc-400">
                Nigerian card, bank transfer or OPay. Covers one {yearly ? "year" : "month"}; pay again in Billing to renew.
              </span>
            </button>
          </div>
        )}
        <p className="mt-4 rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] p-3 text-xs leading-relaxed text-zinc-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-400">
          {usePaystack
            ? `You will pay in Nigerian naira on Paystack's secure checkout by Nigerian card, exactly the ₦ amount above. Your plan then auto-renews at ${formatMoney(periodPrice(plan, period))}/${yearly ? "year" : "month"} until you cancel in Billing. Postbeam never sees or stores your card number.`
            : regional
            ? `You will pay in ${currency.label} on Bachs' secure checkout by ${currency.methods}, exactly the ${currency.code} amount above. This covers one ${yearly ? "year" : "month"} and does not auto-renew; pay again in Billing to renew. Postbeam never sees or stores your card number.`
            : usdFallback
              ? `Bachs does not collect ${currency.label} yet, so this checkout is in USD by card and auto-renews; the ${currency.code} price is an approximate conversion and your bank may apply its own exchange rate. Postbeam never sees or stores your card number.`
              : "You will pay on Bachs' secure checkout by card. Postbeam never sees or stores your card number. USD subscriptions auto-renew; prices shown in other currencies are conversions."}
        </p>
        {usePaystack && paystackEnvironment === "test" && (
          <p className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
            🧪 Paystack test mode: use a Paystack test card on the next
            page. No real money moves until the business is approved.
          </p>
        )}
        {environment === "sandbox" && !usePaystack && (
          <p className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
            🧪 Test mode (Bachs sandbox): use a test card on the next page.
            No real money moves.
          </p>
        )}
        {configured === false && (
          <p className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
            Payments are not configured yet, so checkout is unavailable
            right now. Nothing will be charged.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-red-600/30 bg-red-600/10 p-3 text-xs leading-relaxed text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={paying || configured === false}
          onClick={() => void startCheckout()}
          className="mt-4 w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {paying
            ? "Opening secure checkout…"
            : !signedIn
              ? "Sign in with Google to upgrade"
              : plan.id === "free"
                ? "Switch to Free"
                : usePaystack
                  ? `Pay ${formatMoney(dueToday)} with Paystack`
                  : regional
                    ? `Pay ${formatMoney(dueToday)} with Bachs`
                    : `Pay $${dueToday.toFixed(2)} with Bachs`}
        </button>
        <p className="mt-3 text-center text-xs text-zinc-500">
          Questions? See the{" "}
          <Link href="/accounts" className="underline underline-offset-2">
            Accounts page
          </Link>{" "}
          for what each platform unlocks.
        </p>
      </div>
    </div>
  );
}

function RetentionModal({
  plan,
  busy,
  onAccept,
  onDecline,
  onClose,
}: {
  plan: PlanInfo;
  busy?: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onClose: () => void;
}) {
  const { fmt: formatMoney } = useCurrency();
  const discounted = retentionNextMonthPrice(plan);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Stay on Starter for 40% off next month"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-zinc-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
            Wait — stay for 40% off 🎉
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg px-2 py-1 text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white"
          >
            ✕
          </button>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          We would love you to stay on <strong>Starter</strong>. Keep your
          subscription and your <strong>next month is{" "}
          {formatMoney(discounted)} instead of{" "}
          {formatMoney(plan.pricePerMonth)}</strong> (40% off), then back
          to {formatMoney(plan.pricePerMonth)}/month. YouTube + TikTok
          posting, your schedule and queue all stay exactly as they are —
          and you can still cancel anytime after.
        </p>
        <div className="mt-5 flex items-baseline justify-center gap-3 rounded-2xl bg-emerald-400/10 p-4">
          <span className="text-lg text-zinc-400 line-through">
            {formatMoney(plan.pricePerMonth)}
          </span>
          <span className="text-4xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {formatMoney(discounted)}
          </span>
          <span className="text-sm text-zinc-500">next month only</span>
        </div>
        <button
          type="button"
          onClick={onAccept}
          disabled={busy}
          className="mt-5 w-full rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Applying offer…" : `Keep Starter at ${formatMoney(discounted)} next month`}
        </button>
        <button
          type="button"
          onClick={onDecline}
          className="mt-3 w-full rounded-xl border border-zinc-900/15 px-5 py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
        >
          No thanks, cancel anyway
        </button>
        <p className="mt-3 text-center text-xs text-zinc-500">
          The 40% applies to your next bill only. No charge happens now.
        </p>
      </div>
    </div>
  );
}

function CancelConfirmModal({
  plan,
  period,
  busy,
  onConfirm,
  onClose,
}: {
  plan: PlanInfo;
  busy?: boolean;
  period: BillingPeriod;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Cancel ${plan.name} subscription`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-zinc-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
          Cancel {plan.name}?
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Your {plan.name} plan ({period} billing) will not renew. You
          keep {plan.name} until the end of the
          paid period, then move to Free (YouTube only). Your posts,
          calendar and drafts stay saved. You can re-upgrade anytime.
        </p>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="mt-5 w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Cancelling…" : `Yes, cancel ${plan.name}`}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full rounded-xl border border-zinc-900/15 px-5 py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
        >
          Keep my plan
        </button>
        <p className="mt-3 text-center text-xs text-zinc-500">
          No refund for the current paid period; you keep the plan until it ends.{" "}
          <Link href="/refunds" className="font-medium text-red-600 underline underline-offset-4 dark:text-red-400">
            Refund policy
          </Link>
        </p>
      </div>
    </div>
  );
}

const CANCEL_REASONS = [
  "Too expensive right now",
  "Not posting enough to need it",
  "Missing a platform I need",
  "Features I need aren't available yet",
  "Technical problems / bugs",
  "Found another tool",
  "Taking a break from creating",
  "My channel is paused/closed",
  "Billing/payment problem",
  "Other",
] as const;

function CancelReasonModal({
  plan,
  onSubmit,
  onClose,
}: {
  plan: PlanInfo;
  onSubmit: (reason: string, detail: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Why do you want to cancel?"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
              Why do you want to cancel?
            </h2>
            <p className="mt-0.5 text-sm text-zinc-500">
              Cancelling {plan.name} — one quick question first. It
              helps us improve Postbeam.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg px-2 py-1 text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 space-y-1.5" role="radiogroup" aria-label="Cancel reason">
          {CANCEL_REASONS.map((option) => (
            <label
              key={option}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-sm transition ${
                reason === option
                  ? "border-red-600/60 bg-red-600/[0.06] font-medium text-zinc-900 dark:text-white"
                  : "border-zinc-900/10 text-zinc-700 hover:bg-zinc-900/[0.03] dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[0.03]"
              }`}
            >
              <input
                type="radio"
                name="cancel-reason"
                value={option}
                checked={reason === option}
                onChange={() => setReason(option)}
                className="accent-red-600"
              />
              {option}
            </label>
          ))}
        </div>

        {reason === "Other" && (
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="Tell us more (optional)"
            rows={3}
            className="mt-3 w-full rounded-xl border border-zinc-900/10 bg-transparent px-4 py-3 text-sm text-zinc-900 outline-none focus:border-red-600/60 dark:border-white/10 dark:text-white"
          />
        )}

        <button
          type="button"
          disabled={!reason}
          onClick={() => onSubmit(reason, detail)}
          className="mt-5 w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Continue
        </button>
        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full rounded-xl border border-zinc-900/15 px-5 py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
        >
          Keep my plan
        </button>
      </div>
    </div>
  );
}
