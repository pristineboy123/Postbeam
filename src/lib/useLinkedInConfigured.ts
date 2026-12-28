"use client";

import { useEffect, useState } from "react";

/**
 * Whether the LinkedIn developer app keys are present on the server.
 * Until they are, LinkedIn shows as Coming soon and cannot be selected,
 * even though the integration code is ready. Defaults to false so the
 * platform never flashes selectable before the check answers.
 */
export function useLinkedInConfigured(): boolean {
  const [configured, setConfigured] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/linkedin/status", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { configured?: boolean }) => {
        if (!cancelled) setConfigured(data.configured === true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return configured;
}
