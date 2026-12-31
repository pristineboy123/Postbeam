"use client";

import { useEffect, useState } from "react";

export interface SessionNotice { id: string; title: string; body: string; createdAt: string }

export interface SessionState {
  signedIn: boolean;
  configured: boolean;
  isOwner: boolean;
  isAdmin?: boolean;
  role?: string;
  plan?: string | null;
  paidPlan?: string | null;
  rewardPlan?: string | null;
  rewardUntil?: string | null;
  grantedPlan?: string | null;
  grantUntil?: string | null;
  prepaidPlan?: string | null;
  prepaidUntil?: string | null;
  planSource?: string | null;
  planUntil?: string | null;
  referralCode?: string | null;
  billingPeriod?: string | null;
  paymentsCount?: number;
  subscriptionStatus?: string | null;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string | null;
  credits?: number;
  blocked?: boolean;
  blockReason?: string | null;
  connectionsResetAt?: string | null;
  notices?: SessionNotice[];
  user: { name: string; email: string; picture: string | null } | null;
}

export const GOOGLE_SIGN_IN_URL = "/api/auth/google/start";

export function useSession(): SessionState | null {
  const [session, setSession] = useState<SessionState | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SessionState | null) => {
        if (!cancelled) {
          setSession(
            data ?? {
              signedIn: false,
              configured: false,
              isOwner: false,
              user: null,
            },
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSession({
            signedIn: false,
            configured: false,
            isOwner: false,
            user: null,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return session;
}

export async function signOut(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } finally {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  }
}
