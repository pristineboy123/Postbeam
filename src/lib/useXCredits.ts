"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X_CREDITS_POLL_MS } from "./polling";

export interface XCreditHistoryEntry {
  id: string;
  delta: number;
  balanceAfter: number;
  kind: string;
  reference?: string;
  amountUsd: number | null;
  createdAt: string;
}

export interface XCreditsState {
  balance: number;
  isPro: boolean;
  freeUntil: string | null;
  history: XCreditHistoryEntry[];
  environment?: string | null;
}

export interface PendingCreditPurchase {
  credits: number;
  reference: string | null;
  checkoutId?: string | null;
  balanceBefore: number | null;
  startedAt: number;
}

const PENDING_KEY = "postbeam-pending-x-credit-purchase";

export function savePendingCreditPurchase(pending: PendingCreditPurchase) {
  try {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // Checkout still works; the success page falls back to recent history.
  }
}

export function loadPendingCreditPurchase(): PendingCreditPurchase | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCreditPurchase>;
    if (!parsed.credits || !parsed.startedAt) return null;
    // A checkout abandoned long ago should not leave a permanent banner.
    if (Date.now() - parsed.startedAt > 30 * 60 * 1000) {
      window.sessionStorage.removeItem(PENDING_KEY);
      return null;
    }
    return {
      credits: Number(parsed.credits),
      reference: parsed.reference ?? null,
      checkoutId: parsed.checkoutId ?? null,
      balanceBefore:
        parsed.balanceBefore == null ? null : Number(parsed.balanceBefore),
      startedAt: Number(parsed.startedAt),
    };
  } catch {
    return null;
  }
}

export function clearPendingCreditPurchase() {
  try {
    window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** True only when the server ledger shows this purchase — never guessed. */
export function purchaseConfirmed(
  state: XCreditsState | null,
  pending: PendingCreditPurchase | null,
): boolean {
  if (!state || !pending) return false;
  return state.history.some(
    (entry) =>
      entry.kind === "purchase" &&
      entry.delta === pending.credits &&
      (pending.reference
        ? entry.reference === pending.reference
        : new Date(entry.createdAt).getTime() >= pending.startedAt - 60_000),
  );
}

/**
 * Live X-credit balance/history. Fetches on mount, then polls gently while
 * the tab is visible and refreshes immediately on focus / tab return, so
 * purchases, admin adjustments and (once X launches) post deductions show
 * without a hard refresh.
 */
export function useXCredits(pollMs = X_CREDITS_POLL_MS) {
  const [xCredits, setXCredits] = useState<XCreditsState | null>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await fetch("/api/credits", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as XCreditsState;
        setXCredits((prev) =>
          prev && JSON.stringify(prev) === JSON.stringify(data) ? prev : data,
        );
      }
    } catch {
      // Keep the last known balance; the next poll/focus retries.
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; setState happens after the await
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, pollMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onFocus = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onFocus);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onFocus);
    };
  }, [pollMs, refresh]);

  return { xCredits, refreshXCredits: refresh };
}

/** Recent matching purchase in the server ledger (return-page fallback). */
export function recentPurchaseConfirmed(
  state: XCreditsState | null,
  credits: number,
  withinMs = 15 * 60 * 1000,
): boolean {
  if (!state || !credits) return false;
  const now = Date.now();
  return state.history.some(
    (entry) =>
      entry.kind === "purchase" &&
      entry.delta === credits &&
      now - new Date(entry.createdAt).getTime() < withinMs,
  );
}

/**
 * Ask our server to verify this checkout directly with Bachs and grant if
 * paid (covers a delayed/missed webhook). Returns the server verdict:
 * "paid" | "pending" | "abandoned" | "unmatched" | "unknown".
 */
export async function reconcileCreditPurchase(
  pending: PendingCreditPurchase | null,
  checkoutId?: string | null,
): Promise<string> {
  const id = checkoutId ?? pending?.checkoutId ?? null;
  if (!id) return "unknown";
  try {
    const res = await fetch("/api/credits/reconcile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkoutId: id, reference: pending?.reference ?? undefined }),
    });
    const data = (await res.json().catch(() => ({}))) as { status?: string };
    return data.status ?? "unknown";
  } catch {
    return "unknown";
  }
}
