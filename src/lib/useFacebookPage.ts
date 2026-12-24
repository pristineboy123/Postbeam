"use client";
import { useEffect, useState } from "react";
/** Selected Facebook posting Page name (or prompt) for Create/Bulk pickers. */
export function useFacebookPageLabel(): string | null {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/auth/meta/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!live || !d?.connected) return;
        setLabel(d.needsPageSelection ? "Choose a Page in Accounts" : d.selectedPage?.name ?? null);
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  return label;
}
