"use client";
import { useEffect, useState } from "react";
import {
  classifyFacebookDestination,
  type FacebookDestination,
} from "@/lib/facebookDestination";

/** Facebook destination for Create/Bulk: Page automatic or profile manual. */
export function useFacebookDestination(preferProfile = false): FacebookDestination | null {
  const [dest, setDest] = useState<FacebookDestination | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/auth/meta/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (live) setDest(classifyFacebookDestination(d, preferProfile));
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, [preferProfile]);
  return dest;
}

/** Back-compat label hook. */
export function useFacebookPageLabel(): string | null {
  const dest = useFacebookDestination();
  if (!dest || dest.mode === "not-connected" || dest.mode === "reconnect" || dest.mode === "unknown") return null;
  return dest.label;
}
