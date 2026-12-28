"use client";

import { useEffect, useState } from "react";

/**
 * Brief launch splash for the installed app.
 *
 * The phone generates its own first splash from the web app manifest
 * (icon + app name only — no tagline layout is possible there), so this
 * in-app splash follows it with Pristine's exact layout: logo, then
 * "Postbeam" under the logo, then the write-up under the name.
 * It shows once per app launch, never on in-app navigation, and
 * always clears itself so it can never trap the user.
 */
export default function LaunchSplash() {
  const [phase, setPhase] = useState<"hidden" | "shown" | "fading">("hidden");

  useEffect(() => {
    let standalone = false;
    try {
      standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        window.matchMedia("(display-mode: fullscreen)").matches ||
        (window.navigator as { standalone?: boolean }).standalone === true;
    } catch {
      standalone = false;
    }
    if (!standalone) return;

    try {
      if (sessionStorage.getItem("postbeam-launch-splash") === "shown") return;
      sessionStorage.setItem("postbeam-launch-splash", "shown");
    } catch {
      // Storage unavailable — still show once for this mount.
    }

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const showFrame = window.requestAnimationFrame(() => setPhase("shown"));
    const fadeAt = reduced ? 450 : 1150;
    const fadeTimer = window.setTimeout(() => setPhase("fading"), fadeAt);
    const hideTimer = window.setTimeout(
      () => setPhase("hidden"),
      fadeAt + (reduced ? 0 : 350),
    );
    return () => {
      window.cancelAnimationFrame(showFrame);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black px-6 text-center transition-opacity duration-300 ${
        phase === "fading" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/icons/icon-any-512-v2.png"
        alt=""
        width={112}
        height={112}
        className="h-28 w-28 object-contain"
      />
      <p className="mt-5 text-3xl font-semibold tracking-tight text-white">
        Postbeam
      </p>
      <p className="mt-2 max-w-[17rem] text-base leading-snug text-zinc-300">
        Beam Your Videos To Every Platform
      </p>
    </div>
  );
}
