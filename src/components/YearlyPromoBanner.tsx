"use client";

import Link from "next/link";
import { GOOGLE_SIGN_IN_URL, type SessionState } from "@/lib/useSession";
import { shouldShowYearlyPromo } from "@/lib/yearlyPromo";

/**
 * Long blue yearly-plans promotion. Shown on the landing homepage
 * and on the signed-in Dashboard (above Beam insights). There is no dismiss
 * button: it only stops showing once the member subscribes to a yearly
 * plan (the owner never sees it).
 */
export default function YearlyPromoBanner({
  session,
  className = "mb-10",
}: {
  session: SessionState | null;
  className?: string;
}) {
  if (!shouldShowYearlyPromo(session)) return null;
  const signedIn = Boolean(session?.signedIn);
  return (
    <section
      aria-label="Yearly plans promotion"
      className={`fade-up relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-700 via-blue-600 to-sky-500 text-white shadow-lg shadow-blue-950/25 sm:rounded-3xl sm:shadow-2xl sm:shadow-blue-950/30 ring-1 ring-blue-300/40 ${className}`}
    >
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-36 w-36 sm:-right-16 sm:-top-24 sm:h-64 sm:w-64 rounded-full bg-white/15 blur-3xl" />
      <div className="relative flex items-center gap-3 p-3 sm:gap-7 sm:p-8">
        <div aria-hidden className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-full border-2 border-white/90 text-center leading-none sm:h-24 sm:w-24 sm:border-[3px]">
          <span className="text-sm font-extrabold sm:text-3xl">40%</span>
          <span className="mt-0.5 text-[8px] font-bold tracking-widest sm:mt-1 sm:text-[11px]">OFF</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] sm:text-xs sm:tracking-[0.25em] text-blue-100">Yearly plans</p>
          <h2 className="mt-0.5 text-base font-extrabold leading-tight tracking-tight sm:mt-1.5 sm:text-3xl">Save 40% when you pay yearly</h2>
          <p className="mt-1.5 hidden max-w-2xl text-base leading-relaxed text-blue-50 sm:block">
            One payment for the whole year — same plan, same features, no monthly bill to think about.
          </p>
        </div>
        <Link
          href={signedIn ? "/billing?period=yearly" : `${GOOGLE_SIGN_IN_URL}?returnTo=${encodeURIComponent("/billing?period=yearly")}`}
          className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-zinc-950 px-3 py-2 text-xs font-bold text-white shadow-md transition hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-blue-600 sm:px-6 sm:py-3.5 sm:text-sm sm:shadow-lg"
        >
          Get 40% off →
        </Link>
      </div>
    </section>
  );
}
