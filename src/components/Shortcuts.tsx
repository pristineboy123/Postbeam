"use client";

/**
 * Shortcuts.tsx — keyboard shortcuts for the app pages.
 *
 *   C  →  /create      D  →  /dashboard
 *   P  →  /posts       ?  →  this help modal
 *   Esc closes the modal.
 *
 * Shortcuts never fire while you are typing in a form field,
 * and never when Ctrl / Cmd / Alt is held (those belong to
 * the browser and the operating system).
 *
 * The sidebar's "Press ? for shortcuts" button opens the modal
 * by firing a window event (see OPEN_SHORTCUTS_EVENT below),
 * so the two components do not need shared state.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Event the sidebar button fires to open the shortcuts modal. */
export const OPEN_SHORTCUTS_EVENT = "postbeam-open-shortcuts";

const SHORTCUTS: { key: string; label: string; href?: string }[] = [
  { key: "C", label: "Create a post", href: "/create" },
  { key: "D", label: "Go to Dashboard", href: "/dashboard" },
  { key: "P", label: "Go to Posts", href: "/posts" },
  { key: "?", label: "Show keyboard shortcuts" },
  { key: "Esc", label: "Close this window" },
];

/** True when the key press is going into a form field. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""]',
    ) !== null
  );
}

export default function Shortcuts() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Esc always closes the modal, even mid-typing.
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      // Leave browser/OS shortcuts (Ctrl+C, Cmd+P, …) alone.
      // Shift is allowed: "?" needs it on many keyboards.
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.repeat) return; // holding a key down fires once
      if (isTyping(event.target)) return;

      if (event.key === "?") {
        event.preventDefault();
        setOpen(true);
        return;
      }
      const match = SHORTCUTS.find(
        (s) => s.href && s.key.toLowerCase() === event.key.toLowerCase(),
      );
      if (match?.href) {
        setOpen(false);
        router.push(match.href);
      }
    };

    const onOpenRequest = () => setOpen(true);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, onOpenRequest);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, onOpenRequest);
    };
  }, [router]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="w-full max-w-sm rounded-2xl border border-zinc-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-900"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            autoFocus
            onClick={() => setOpen(false)}
            aria-label="Close keyboard shortcuts"
            className="rounded-lg px-2 py-1 text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white"
          >
            ✕
          </button>
        </div>

        <ul className="mt-4 space-y-2">
          {SHORTCUTS.map((shortcut) => (
            <li
              key={shortcut.key}
              className="flex items-center justify-between gap-4 text-sm text-zinc-700 dark:text-zinc-300"
            >
              <span>{shortcut.label}</span>
              <kbd className="shrink-0 rounded-md border border-zinc-900/15 bg-zinc-900/[0.04] px-2 py-0.5 font-mono text-xs font-semibold text-zinc-900 dark:border-white/15 dark:bg-white/[0.06] dark:text-white">
                {shortcut.key}
              </kbd>
            </li>
          ))}
        </ul>

        <p className="mt-4 text-xs text-zinc-500">
          Shortcuts pause while you are typing in a form.
        </p>
      </div>
    </div>
  );
}
