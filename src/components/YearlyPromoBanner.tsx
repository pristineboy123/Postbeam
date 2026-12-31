"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { GOOGLE_SIGN_IN_URL } from "@/lib/useSession";

/**
 * Long blue yearly-plans promotion. Shown on the landing homepage and on
 * the signed-in Dashboard (above Beam insights); each surface has its own
 * dismiss key so closing one does not hide the other.
 */
export default function YearlyPromoBanner({
  signedIn,
  dismissKey = "postbeam-yearly-promo-dismissed",
  className = "mb-10",
}: {
  signedIn: boolean;
  dismissKey?: string;
  className?: string;
}) {
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is browser-only
      setDismissed(localStorage.getItem(dismissKey) === "1");
    } catch {
      setDismissed(false);
    }
  }, [dismissKey]);
  if (dismissed) return null;
  return (
    <section
      aria-label="Yearly plans promotion"
      className={`fade-up relative overflow-hidden rounded-3xl bg-gradient-to-r from-blue-700 via-blue-600 to-sky-500 text-white shadow-2xl shadow-blue-950/30 ring-1 ring-blue-300/40 ${className}`}
    >
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/15 blur-3xl" />
      <div className="relative flex flex-col gap-5 p-6 pr-12 sm:flex-row sm:items-center sm:gap-7 sm:p-8 sm:pr-14">
        <div aria-hidden className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full border-[3px] border-white/90 text-center leading-none sm:h-24 sm:w-24">
          <span className="text-2xl font-extrabold sm:text-3xl">40%</span>
          <span className="mt-1 text-[11px] font-bold tracking-widest">OFF</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-100">Yearly plans</p>
          <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight sm:text-3xl">Save 40% when you pay yearly</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-blue-50 sm:text-base">
            One payment for the whole year — same plan, same features, no monthly bill to think about.
          </p>
        </div>
        <Link
          href={signedIn ? "/billing?period=yearly" : `${GOOGLE_SIGN_IN_URL}?returnTo=${encodeURIComponent("/billing?period=yearly")}`}
          className="inline-flex shrink-0 items-center justify-center rounded-full bg-zinc-950 px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-blue-600 sm:self-center"
        >
          Get 40% off →
        </Link>
      </div>
      <button
        type="button"
        aria-label="Dismiss yearly plans promotion"
        onClick={() => {
          setDismissed(true);
          try { localStorage.setItem(dismissKey, "1"); } catch {}
        }}
        className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-blue-100 transition hover:bg-white/15 hover:text-white focus:outline-none focus:ring-2 focus:ring-white"
      >
        ✕
      </button>
    </section>
  );
}
