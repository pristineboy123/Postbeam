"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

function Capture() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const ref = (searchParams.get("ref") ?? "").trim().replace(/^@+/, "").slice(0, 64);

  useEffect(() => {
    if (!ref) return;
    try {
      localStorage.setItem("postbeam-ref", ref);
    } catch { }
    document.cookie = `postbeam_ref=${encodeURIComponent(ref)}; path=/; max-age=${30 * 24 * 60 * 60}; samesite=lax`;
    if (pathname === "/" || pathname === "/signup") {
      fetch("/api/auth/session", { cache: "no-store" }).catch(() => null);
    }
  }, [ref, pathname]);

  return null;
}

export default function ReferralCapture() {
  return (
    <Suspense fallback={null}>
      <Capture />
    </Suspense>
  );
}
