"use client";

/**
 * useSession.ts — who is signed in with Google?
 *
 * Reads /api/auth/session once per page (the session itself
 * lives in an encrypted httpOnly cookie the browser JS cannot
 * read). Returns null while checking.
 */

import { useEffect, useState } from "react";

export interface SessionState {
  signedIn: boolean;
  configured: boolean;
  isOwner: boolean;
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

/** Sign out of Postbeam, then back to the landing page. */
export async function signOut(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } finally {
    // Full reload on purpose: clears all signed-in client state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  }
}
