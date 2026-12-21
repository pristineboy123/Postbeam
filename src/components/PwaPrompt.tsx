"use client";

/**
 * PwaPrompt.tsx — makes Postbeam installable like a real app.
 *
 * Two jobs, no extra dependency:
 *   1. Register the service worker (public/sw.js) in production,
 *      so Postbeam gets an offline fallback page. Skipped in
 *      development so cached files never confuse local testing.
 *   2. Catch the browser's "beforeinstallprompt" event and show
 *      our own friendly "Install Postbeam" card instead of the
 *      browser's tiny default prompt. Dismissing it is remembered
 *      in localStorage, and it never shows when Postbeam is
 *      already running as an installed app.
 *
 * Note: browsers only offer install on a secure site (HTTPS, or
 * localhost while testing) — another reason hosting comes next.
 */

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

const DISMISS_KEY = "postbeam-install-dismissed-v1";

/** The browser's install event (not in TypeScript's DOM types yet). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function PwaPrompt() {
  const [visible, setVisible] = useState(false);
  const deferredPrompt = useRef<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    // 1) Service worker — production only.
    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // Offline support is a bonus; never break the app for it.
        });
    }

    // 2) Install prompt.
    const alreadyInstalled =
      window.matchMedia("(display-mode: standalone)").matches ||
      // iOS Safari's older flag for home-screen apps.
      (window.navigator as { standalone?: boolean }).standalone === true;
    if (alreadyInstalled) return;
    try {
      if (window.localStorage.getItem(DISMISS_KEY)) return;
    } catch {
      // Storage blocked — still allow the prompt once.
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      deferredPrompt.current = event as BeforeInstallPromptEvent;
      setVisible(true);
    };
    const onInstalled = () => setVisible(false);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!visible) return null;

  async function install() {
    const promptEvent = deferredPrompt.current;
    setVisible(false);
    if (!promptEvent) return;
    await promptEvent.prompt();
    await promptEvent.userChoice;
    deferredPrompt.current = null;
  }

  function dismiss() {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, new Date().toISOString());
    } catch {
      // Nothing to remember it in — fine.
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Install Postbeam"
      className="fixed bottom-4 left-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-2xl border border-zinc-900/10 bg-white p-3 pr-4 shadow-xl shadow-black/10 dark:border-white/10 dark:bg-zinc-900 dark:shadow-black/40 sm:max-w-sm"
    >
      <Image
        src="/postbeam-logo.jpg"
        alt=""
        width={44}
        height={44}
        className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-zinc-900/10 dark:ring-white/10"
      />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-zinc-900 dark:text-white">
          Install Postbeam
        </p>
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          Add it to your home screen and open it like an app.
        </p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={install}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
          >
            Install app
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="rounded-lg border border-zinc-900/15 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
