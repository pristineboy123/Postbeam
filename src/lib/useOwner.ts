"use client";

/**
 * useOwner.ts — is the Admin owner panel unlocked on this browser?
 *
 * Returns:
 *   null  — still checking (first render; render nothing admin-y)
 *   true  — owner unlocked here: show panel + sidebar Admin link
 *   false — locked: hide Admin completely (the default for members)
 *
 * Same pattern as usePlan/useProfile: read localStorage on mount,
 * reload whenever the unlock changes anywhere in the app.
 * See lib/owner.ts for how the unlock works and the future
 * OWNER_EMAIL / Google sign-in check.
 */

import { useEffect, useState } from "react";
import { isOwnerUnlocked, OWNER_CHANGED_EVENT } from "./owner";

export function useOwner(): boolean | null {
  const [unlocked, setUnlocked] = useState<boolean | null>(null);

  useEffect(() => {
    const refresh = () => setUnlocked(isOwnerUnlocked());
    refresh();
    window.addEventListener(OWNER_CHANGED_EVENT, refresh);
    // "storage" fires when another browser tab changes localStorage.
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(OWNER_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  return unlocked;
}
