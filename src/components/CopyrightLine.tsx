"use client";

import { useSyncExternalStore } from "react";

function subscribe() {
  return () => {};
}

export default function CopyrightLine({ className = "" }: { className?: string }) {
  const year = useSyncExternalStore(
    subscribe,
    () => new Date().getFullYear(),
    () => 2026,
  );
  return (
    <p className={`text-center text-sm text-zinc-500 dark:text-zinc-500 ${className}`}>
      © {year} Postbeam. All rights reserved.
    </p>
  );
}
