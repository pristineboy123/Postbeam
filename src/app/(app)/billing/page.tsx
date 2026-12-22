"use client";

/**
 * billing/page.tsx — choose your plan, at "/billing".
 *
 * Pristine's pricing (no slashed/list prices), with a
 * Monthly / Yearly toggle. Yearly = 40% discount
 * (pay 60% of monthly x 12, billed once a year):
 *   Free         $0            → YouTube only
 *   Basic        $8/mo · $57.60/year ($4.80/mo)
 *                → YouTube + TikTok; first-timers pay $1 for
 *                  the first month on monthly billing
 *   Creator      $21/mo · $151.20/year ($12.60/mo)
 *                → all 4 video platforms
 *   Professional $50/mo · $360/year ($30/mo)
 *                → 4 video platforms + pro features;
 *                  X + LinkedIn coming soon, included at launch
 *
 * Payments are NOT connected yet (Stripe is the next step), so
 * the checkout modal is a clearly-labelled preview: it shows
 * exactly what would be charged, but no card is collected and
 * no money moves. "Preview upgrade" just saves the plan +
 * billing period in this browser so the rest of the UI updates.
 */

import { useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import PlatformIcon from "@/components/PlatformIcon";
import {
  acceptBasicRetentionOffer,
  periodPrice,
  PLANS,
  REFERRAL_REWARDS,
  planInfo,
  isRetentionEligible,
  recordCancelReason,
  retentionNextMonthPrice,
  savePlan,
  setSimulatedPaymentsCount,
  yearlyMonthlyEquivalent,
  yearlyPrice,
  yearlySavings,
  type BillingPeriod,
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
import { PLATFORMS } from "@/lib/types";
import { useCurrency } from "@/lib/currency";
import CurrencySelector from "@/components/CurrencySelector";

export default function BillingPage() {
  const { toast } = useToasts();
  const { fmt: formatMoney } = useCurrency();
  const profile = useProfile();
  const currentPlanId = usePlan();
  const currentPeriod = useBillingPeriod();
  const retentionOffer = useRetentionOffer();
  const paymentsCount = usePaymentsCount();
  const current = planInfo(currentPlanId);
  const session = useSession();
  const isOwner = session?.isOwner === true;
  // Monthly / Yearly toggle (default Monthly).
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  // Which plan's checkout modal is open (null = closed).
  const [checkoutPlan, setCheckoutPlan] = useState<PlanInfo | null>(null);
  const [notice, setNotice] = useState("");
  // Cancel flow order: reason survey -> (Basic monthly AND
  // eligible only) 40% retention offer -> confirm cancel.
  const [cancelStep, setCancelStep] = useState<
    null | "reason" | "retention" | "confirm"
  >(null);

  const isPaid = current.pricePerMonth > 0;
  // Pristine's eligibility rule: ONLY Basic monthly, only after
  // BOTH month 1 ($1) and month 2 ($8) were actually paid
  // (>= 2 successful payments), and only once. If the second $8
  // was never paid, no offer pops up. Creator/Professional: never.
  const showRetention =
    currentPlanId === "basic" &&
    currentPeriod === "monthly" &&
    paymentsCount >= 2 &&
    !retentionOffer &&
    isRetentionEligible();

  function startCancel() {
    setCancelStep("reason");
  }

  function submitReason(reason: string, detail: string) {
    recordCancelReason(reason, detail);
    toast("Thanks for the feedback");
    setCancelStep(showRetention ? "retention" : "confirm");
  }

  function acceptRetention() {
    acceptBasicRetentionOffer();
    setCancelStep(null);
    toast("Staying on Basic — 40% off your next month ($4.80)");
    setNotice(
      "Offer applied (preview): your next Basic bill is $4.80 instead of $8 (40% off), then back to $8/month. Cancel anytime after. When Stripe connects this applies as a one-invoice coupon — no charge has happened yet.",
    );
  }

  function confirmCancel() {
    const was = current.name;
    savePlan("free", "monthly");
    setCancelStep(null);
    toast(`${was} cancelled (preview) — now on Free`);
    setNotice(
      `Preview only: your ${was} subscription is shown as cancelled and you're back on Free in this browser. With real billing (Stripe, next step) you would keep ${was} until the end of the paid period, then move to Free — no further charge.`,
    );
  }

  function previewUpgrade(plan: PlanInfo) {
    savePlan(plan.id, period);
    setCheckoutPlan(null);
    toast(`Preview: now shown on the ${plan.name} plan (${period}) — no charge`);
    setNotice(
      `Preview only: you're now shown as being on the ${plan.name} plan (${period} billing) in this browser. No card was charged — real payments connect with Stripe next.`,
    );
  }

  // Referral link uses the member's username (Profile page).
  const referralLink = `https://postbeam.com/?ref=${encodeURIComponent(profile.username || "you")}`;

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

      {/* Current plan banner */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-600/25 bg-red-600/[0.06] p-5">
        <div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Your current plan</p>
          <p className="mt-0.5 text-lg font-semibold text-zinc-900 dark:text-white">
            {isOwner ? "Owner — all plans unlocked" : current.name}
            <span className="ml-2 text-sm font-normal text-zinc-500">
              {isOwner
                ? "Every platform and Professional feature, free for the creator account"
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
          🎉 Retention offer applied: <strong>40% off your next Basic
          bill — {formatMoney(retentionNextMonthPrice(current))} instead
          of {formatMoney(current.pricePerMonth)}</strong>, then back to{" "}
          {formatMoney(current.pricePerMonth)}/month. Cancel anytime
          after. <span className="opacity-80">(Preview — Stripe will
          apply this as a one-invoice coupon.)</span>
        </p>
      )}

      {/* Manage subscription / cancel (paid plans only) */}
      {isPaid && (
        <section className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-5 dark:border-white/10 dark:bg-white/[0.03]">
          <div>
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              Manage subscription
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {current.name} · {currentPeriod} billing. Cancel anytime —
              you keep the plan until the end of the paid period.
            </p>
            {currentPlanId === "basic" && currentPeriod === "monthly" && (
              <div className="mt-3 text-xs leading-relaxed text-zinc-500">
                <p>
                  Payment history (preview): month 1 — $1{" "}
                  {paymentsCount >= 1 ? "paid ✓" : "not paid"} · month 2
                  — $8 {paymentsCount >= 2 ? "paid ✓" : "not paid yet"}.
                  The 40% stay offer only appears after both are paid.
                </p>
                <div
                  role="group"
                  aria-label="Simulate payment history (preview only)"
                  className="mt-2 inline-flex rounded-full border border-dashed border-zinc-400/50 p-1"
                >
                  {[
                    { count: 1, label: "Simulate: paid 1 month" },
                    { count: 2, label: "Simulate: paid 2+ months" },
                  ].map((option) => (
                    <button
                      key={option.count}
                      type="button"
                      aria-pressed={
                        option.count === 1
                          ? paymentsCount < 2
                          : paymentsCount >= 2
                      }
                      onClick={() => setSimulatedPaymentsCount(option.count)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        (option.count === 1
                          ? paymentsCount < 2
                          : paymentsCount >= 2)
                          ? "bg-zinc-800 text-white dark:bg-white dark:text-zinc-900"
                          : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <span className="ml-2">Preview only — Stripe invoice
                history will decide this for real.</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={startCancel}
            className="rounded-xl border border-red-600/40 px-5 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-600/10 dark:text-red-400"
          >
            Cancel subscription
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

      {/* Monthly / Yearly toggle */}
      <div className="mb-8 flex justify-center">
        <div
          role="group"
          aria-label="Billing period"
          className="relative grid grid-cols-2 rounded-full border border-zinc-900/10 bg-zinc-900/[0.04] p-1 dark:border-white/10 dark:bg-white/[0.04]"
        >
          {/* Sliding highlight behind the selected option */}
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

      {/* The four pricing cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {PLANS.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            period={period}
            isCurrent={plan.id === currentPlanId && period === currentPeriod}
            onUpgrade={() => setCheckoutPlan(plan)}
          />
        ))}
      </section>

      <p className="mt-4 text-center text-xs text-zinc-500">
        Prices in US dollars. Monthly: Basic $8 (first-timers pay $1 for
        the first month), Creator $21, Professional $50. Yearly saves
        40% — Basic $57.60/year, Creator $151.20/year, Professional
        $360/year, billed once a year. X and LinkedIn are coming soon
        and will be included in Professional at launch. Cancel anytime —
        you keep the plan until the end of the paid period.
      </p>

      {/* Comparison table: which platforms each plan unlocks */}
      <section className="mt-10 overflow-x-auto rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
        <h2 className="font-semibold text-zinc-900 dark:text-white">Compare plans</h2>
        <table className="mt-4 w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-zinc-500">
              <th className="py-2 pr-4 font-medium">Platform</th>
              {PLANS.map((plan) => (
                <th key={plan.id} className="px-4 py-2 text-center font-medium">
                  {plan.name}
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
                    ) : plan.platforms.includes(platform.id) ? (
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
          </tbody>
        </table>
      </section>

      {/* Referral card */}
      <section className="mt-6 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-zinc-900 dark:text-white">
              🎁 Invite a creator, earn a free month
            </h2>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Share your link. When a friend signs up through it and
              subscribes to the Creator or Professional plan, you earn
              1 month free — the plan one tier below theirs:
            </p>
          </div>
          <span className="rounded-full border border-zinc-400/25 bg-zinc-400/10 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Referrals: 0 · Preview
          </span>
        </div>
        {/* Reward table: friend's plan -> your free month.
            Rows come from REFERRAL_REWARDS in lib/plan.ts. */}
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
          earn you another. Already on a higher plan? That one
          reward month extends your current plan by a month instead
          of downgrading you. Honest
          note: referral tracking and rewards activate when real
          accounts + payments connect (the reward will apply as a free
          month/coupon) — the count above is a preview (0) until then.
        </p>
      </section>

      {/* Billing history */}
      <section className="mt-6 rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
        <h2 className="font-semibold text-zinc-900 dark:text-white">Billing history</h2>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          No payments yet. When payments are connected (Stripe), your
          invoices and receipts will appear here.
        </p>
      </section>

      {/* Cancel flow: reason survey -> retention offer (eligible
          Basic monthly only) -> confirm */}
      {cancelStep === "reason" && (
        <CancelReasonModal
          plan={current}
          onSubmit={submitReason}
          onClose={() => setCancelStep(null)}
        />
      )}
      {cancelStep === "retention" && (
        <RetentionModal
          plan={current}
          onAccept={acceptRetention}
          onDecline={() => setCancelStep("confirm")}
          onClose={() => setCancelStep(null)}
        />
      )}
      {cancelStep === "confirm" && (
        <CancelConfirmModal
          plan={current}
          period={currentPeriod}
          onConfirm={confirmCancel}
          onClose={() => setCancelStep(null)}
        />
      )}

      {/* Checkout-style preview modal */}
      {checkoutPlan && (
        <CheckoutModal
          plan={checkoutPlan}
          period={period}
          onClose={() => setCheckoutPlan(null)}
          onPreviewUpgrade={() => previewUpgrade(checkoutPlan)}
        />
      )}
    </div>
  );
}

/**
 * Logos for a plan: the platforms it can post to, plus any
 * coming-soon platforms included at launch (Professional shows
 * X + LinkedIn) with a small "Coming soon" badge. Display only —
 * those platforms stay unselectable until they launch.
 */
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

/** One pricing card (Free / Basic / Creator / Professional). */
function PlanCard({
  plan,
  period,
  isCurrent,
  onUpgrade,
}: {
  plan: PlanInfo;
  period: BillingPeriod;
  isCurrent: boolean;
  onUpgrade: () => void;
}) {
  const { fmt: formatMoney } = useCurrency();
  const featured = plan.id === "creator";
  // Creator ("Most popular") stands out more on yearly billing,
  // where the 40% saving makes it the best-value pick.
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

      {/* Price. Monthly: Basic $1 first month, then $8/month.
          Yearly: 40% off — yearly total big, per-month
          equivalent small, no $1 offer. */}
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

      {/* Platform logos included in this plan. Professional also
          shows the X + LinkedIn logos with a Coming soon badge —
          they are part of Professional, included at launch. */}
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
          Upgrade to {plan.name}
          {period === "monthly" && plan.firstMonthPrice !== undefined
            ? ` — ${formatMoney(plan.firstMonthPrice)} first month`
            : ""}
        </button>
      )}
    </article>
  );
}

/**
 * Checkout preview. Shows the exact charges that WOULD happen.
 * Card fields are disabled on purpose: we never collect or store
 * card numbers ourselves — Stripe will handle that securely.
 */
function CheckoutModal({
  plan,
  period,
  onClose,
  onPreviewUpgrade,
}: {
  plan: PlanInfo;
  period: BillingPeriod;
  onClose: () => void;
  onPreviewUpgrade: () => void;
}) {
  const { fmt: formatMoney } = useCurrency();
  const yearly = period === "yearly" && plan.pricePerMonth > 0;
  // The $1 first-month offer is monthly-billing only.
  const dueToday =
    !yearly && plan.firstMonthPrice !== undefined
      ? plan.firstMonthPrice
      : periodPrice(plan, period);
  // Renewal date = one month / one year from today, display only.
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

        {/* Order summary — exactly what would be charged */}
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
              ${dueToday.toFixed(2)}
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
                Then {formatMoney(periodPrice(plan, period))} /{" "}
                {yearly ? "year" : "month"} from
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
            <dt className="text-zinc-600 dark:text-zinc-400">Cancel</dt>
            <dd className="font-medium text-zinc-900 dark:text-white">Anytime</dd>
          </div>
        </dl>

        {/* Disabled payment fields — honest preview */}
        <div className="mt-5 space-y-3" aria-disabled="true">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Card number
            <input
              disabled
              placeholder="•••• •••• •••• ••••"
              className="mt-1 w-full cursor-not-allowed rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] px-3 py-2.5 text-sm text-zinc-400 dark:border-white/10 dark:bg-white/[0.03]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Expiry
              <input
                disabled
                placeholder="MM / YY"
                className="mt-1 w-full cursor-not-allowed rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] px-3 py-2.5 text-sm text-zinc-400 dark:border-white/10 dark:bg-white/[0.03]"
              />
            </label>
            <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              CVC
              <input
                disabled
                placeholder="•••"
                className="mt-1 w-full cursor-not-allowed rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] px-3 py-2.5 text-sm text-zinc-400 dark:border-white/10 dark:bg-white/[0.03]"
              />
            </label>
          </div>
        </div>

        <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
          Payments are being connected next (Stripe) — no card is charged
          yet, and Postbeam never stores card numbers. Use Preview upgrade
          to see how the app looks on this plan.
        </p>

        <button
          type="button"
          onClick={onPreviewUpgrade}
          className="mt-4 w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500"
        >
          Preview upgrade to {plan.name} (no charge)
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

/**
 * Basic-only retention ("save") offer. Pristine's rule: a Basic
 * monthly member who paid $1 then $8 and tries to cancel before
 * the third month is offered 40% off that next month
 * ($8 -> $4.80), then back to $8/month. Creator/Professional
 * never see this. Preview until Stripe applies the coupon.
 */
function RetentionModal({
  plan,
  onAccept,
  onDecline,
  onClose,
}: {
  plan: PlanInfo;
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
      aria-label="Stay on Basic for 40% off next month"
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
          We would love you to stay on <strong>Basic</strong>. Keep your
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
          className="mt-5 w-full rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500"
        >
          Keep Basic at {formatMoney(discounted)} next month
        </button>
        <button
          type="button"
          onClick={onDecline}
          className="mt-3 w-full rounded-xl border border-zinc-900/15 px-5 py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
        >
          No thanks, cancel anyway
        </button>
        <p className="mt-3 text-center text-xs text-zinc-500">
          Preview — when payments connect (Stripe), the 40% applies as a
          one-invoice coupon to your next bill. No charge happens now.
        </p>
      </div>
    </div>
  );
}

/**
 * Final cancel confirmation. Creator/Professional (and Basic
 * yearly, or Basic after declining/already using the offer) come
 * straight here — no retention discount for them.
 */
function CancelConfirmModal({
  plan,
  period,
  onConfirm,
  onClose,
}: {
  plan: PlanInfo;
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
          Your {plan.name} plan ({period} billing) will not renew. With
          real billing you would keep {plan.name} until the end of the
          paid period, then move to Free (YouTube only). Your posts,
          calendar and drafts stay saved. You can re-upgrade anytime.
        </p>
        <button
          type="button"
          onClick={onConfirm}
          className="mt-5 w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500"
        >
          Yes, cancel {plan.name}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full rounded-xl border border-zinc-900/15 px-5 py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
        >
          Keep my plan
        </button>
        <p className="mt-3 text-center text-xs text-zinc-500">
          Preview — payments are not connected yet (Stripe next), so
          nothing is charged or refunded.
        </p>
      </div>
    </div>
  );
}

/** The 10 cancel reasons (radio list, Other gets a text box). */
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

/**
 * Step 1 of cancelling for EVERY paid plan: "Why do you want to
 * cancel?" The answer is stored locally (preview analytics).
 * Next step is the Basic retention offer if eligible, otherwise
 * the plain confirm — Creator/Professional never see an offer.
 */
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
