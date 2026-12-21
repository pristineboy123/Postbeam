"use client";

/**
 * UpgradeModal.tsx — the plan-upgrade pop-up.
 *
 * Whenever a member clicks a platform their plan does not
 * include (e.g. a Free member tapping TikTok, or a Basic
 * member tapping Instagram), this modal explains which plan
 * unlocks it instead of silently doing nothing.
 *
 * How to use it from any platform picker:
 *
 *   const { promptIfLocked } = useUpgradePrompt();
 *   function toggle(id) {
 *     // Returns true when a pop-up was shown — stop there.
 *     // Removing an already-selected platform always passes,
 *     // even if it is above the member's plan (example posts
 *     // can carry extra platforms; re-adding one is gated).
 *     if (promptIfLocked(id, selected.includes(id))) return;
 *     ...normal toggle...
 *   }
 *
 * Coming-soon platforms (X, LinkedIn) get a matching
 * "Coming soon — included in Professional at launch" variant.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import Link from "next/link";
import PlatformIcon from "@/components/PlatformIcon";
import {
  formatMoney,
  planIncludes,
  planInfo,
  planNeededFor,
  yearlyMonthlyEquivalent,
  yearlyPrice,
} from "@/lib/plan";
import { usePlan } from "@/lib/usePlan";
import { platformInfo, type PlatformId } from "@/lib/types";

interface UpgradePrompt {
  /**
   * Call before toggling a platform. Shows the pop-up and
   * returns true if the platform cannot be added right now
   * (plan-locked or coming soon). Returns false when the
   * toggle may proceed — including removing a platform that
   * is already selected, whatever the plan.
   */
  promptIfLocked: (id: PlatformId, currentlySelected: boolean) => boolean;
}

const UpgradeContext = createContext<UpgradePrompt>({
  promptIfLocked: () => false,
});

export function useUpgradePrompt() {
  return useContext(UpgradeContext);
}

export function UpgradeProvider({ children }: { children: React.ReactNode }) {
  const planId = usePlan();
  const [platformId, setPlatformId] = useState<PlatformId | null>(null);

  const promptIfLocked = useCallback(
    (id: PlatformId, currentlySelected: boolean) => {
      // Removing is always allowed — even above-plan platforms
      // on example/grandfathered posts. Only ADDING is gated,
      // so removing TikTok then tapping it again on Free/Basic
      // correctly pops the upgrade notice.
      if (currentlySelected) return false;
      const info = platformInfo(id);
      if (info.comingSoon || !planIncludes(planId, id)) {
        setPlatformId(id);
        return true;
      }
      return false;
    },
    [planId],
  );

  const close = useCallback(() => setPlatformId(null), []);

  // Esc closes the pop-up. Capture phase + stopPropagation so
  // the calendar day panel underneath does not also close.
  useEffect(() => {
    if (!platformId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [platformId, close]);

  const platform = platformId ? platformInfo(platformId) : null;
  const comingSoon = Boolean(platform?.comingSoon);
  // Coming-soon platforms launch inside Professional; locked
  // platforms point at the cheapest plan that unlocks them.
  const required = platform
    ? comingSoon
      ? planInfo("professional")
      : planNeededFor(platform.id)
    : null;
  const current = planInfo(planId);

  return (
    <UpgradeContext.Provider value={{ promptIfLocked }}>
      {children}
      {platform && required && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={
            comingSoon
              ? `${platform.name} is coming soon`
              : `Upgrade to use ${platform.name}`
          }
          onClick={close}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-zinc-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <PlatformIcon id={platform.id} size={44} />
                <div>
                  <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
                    {comingSoon
                      ? `${platform.name} is coming soon`
                      : `${platform.name} is on the ${required.name} plan`}
                  </h2>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {comingSoon
                      ? `Included in Professional at launch — no extra cost for Professional members.`
                      : `Upgrade to ${required.name} to post to ${platform.name}.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="rounded-full p-1.5 text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Current plan vs required plan */}
            <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-3 dark:border-white/10 dark:bg-white/[0.03]">
                <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  Your plan
                </p>
                <p className="mt-1 font-semibold text-zinc-900 dark:text-white">
                  {current.name}
                </p>
                <p className="text-zinc-600 dark:text-zinc-400">
                  {current.pricePerMonth === 0
                    ? "Free"
                    : `${formatMoney(current.pricePerMonth)}/month`}
                </p>
              </div>
              <div className="rounded-2xl border border-red-600/30 bg-red-600/[0.06] p-3 dark:border-red-500/30">
                <p className="text-xs font-medium uppercase tracking-wide text-red-600 dark:text-red-400">
                  {comingSoon ? "Included in" : "You need"}
                </p>
                <p className="mt-1 font-semibold text-zinc-900 dark:text-white">
                  {required.name}
                </p>
                <p className="text-zinc-600 dark:text-zinc-400">
                  {formatMoney(required.pricePerMonth)}/month
                  {required.firstMonthPrice !== undefined &&
                    ` · first month ${formatMoney(required.firstMonthPrice)}`}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  or {formatMoney(yearlyPrice(required))}/year (
                  {formatMoney(yearlyMonthlyEquivalent(required))}/month,
                  save 40%)
                </p>
              </div>
            </div>

            {/* What the required plan includes */}
            <div className="mt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                {required.name} includes
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {required.platforms.map((id) => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-900/10 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:border-white/10 dark:text-zinc-300"
                  >
                    <PlatformIcon id={id} size={16} />
                    {platformInfo(id).name}
                  </span>
                ))}
                {required.comingSoonPlatforms?.map((id) => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    <PlatformIcon id={id} size={16} />
                    {platformInfo(id).name}
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      Soon
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <Link
                href="/billing"
                onClick={close}
                className="flex-1 rounded-xl bg-red-600 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-red-500"
              >
                {comingSoon
                  ? "See Professional plan"
                  : `Upgrade to ${required.name}`}
              </Link>
              <button
                type="button"
                onClick={close}
                className="flex-1 rounded-xl border border-zinc-900/15 px-4 py-3 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
              >
                Not now
              </button>
            </div>
          </div>
        </div>
      )}
    </UpgradeContext.Provider>
  );
}
