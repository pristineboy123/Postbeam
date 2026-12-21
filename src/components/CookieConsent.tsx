"use client";

/**
 * CookieConsent.tsx — the cookie banner every professional site
 * shows (Europe's GDPR / ePrivacy rules expect it).
 *
 * Honest copy: Postbeam currently uses only essential browser
 * storage (localStorage for your posts, plan, profile and theme)
 * — no advertising or tracking cookies. The banner still asks
 * once, remembers the answer in localStorage, and never nags
 * again. When analytics/marketing tools arrive later, "decline"
 * is the switch that keeps them off.
 */

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

const CONSENT_KEY = "postbeam-cookie-consent-v1";

/** Has the visitor already answered? (localStorage = external store) */
function hasAnswered(): boolean {
  try {
    return Boolean(window.localStorage.getItem(CONSENT_KEY));
  } catch {
    // Storage blocked — show the banner; the choice just
    // cannot be remembered between visits.
    return false;
  }
}

function subscribeNever(): () => void {
  return () => {};
}

export default function CookieConsent() {
  const [dismissed, setDismissed] = useState(false);
  // Server snapshot "true" (hidden) so prerendered HTML has no
  // banner; the browser then reveals it only if unanswered.
  const answered = useSyncExternalStore(subscribeNever, hasAnswered, () => true);

  if (answered || dismissed) return null;

  function choose(choice: "accepted" | "declined") {
    setDismissed(true);
    try {
      window.localStorage.setItem(
        CONSENT_KEY,
        JSON.stringify({ choice, at: new Date().toISOString() }),
      );
    } catch {
      // Nothing to remember it in — fine.
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Cookie consent"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-3xl border border-zinc-900/10 bg-white p-5 shadow-2xl shadow-black/15 dark:border-white/10 dark:bg-zinc-900 dark:shadow-black/50"
    >
      <p className="text-sm font-semibold text-zinc-900 dark:text-white">
        🍪 Cookies &amp; browser storage
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
        Postbeam uses essential browser storage to remember your posts, plan
        and theme. We don&apos;t use advertising or tracking cookies. Read
        our{" "}
        <Link
          href="/privacy"
          className="font-medium text-red-600 underline decoration-red-500/50 underline-offset-4 hover:text-red-500 dark:text-red-400"
        >
          privacy policy
        </Link>
        .
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => choose("accepted")}
          className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500"
        >
          Accept
        </button>
        <button
          type="button"
          onClick={() => choose("declined")}
          className="rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
        >
          Decline non-essential
        </button>
      </div>
    </div>
  );
}
