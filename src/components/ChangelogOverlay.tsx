"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CHANGELOG_ENTRIES } from "@/lib/changelog";

const DISMISS_KEY = "postbeam-changelog-dismissed";

/**
 * Floating "What's new" overlay on the landing page, top-left on phones, bottom-left on larger screens. Shows the latest changelog entries;
 * closing it leaves a small pill to reopen. Dismissal is remembered
 * per latest entry, so a new update brings the card back.
 */
export default function ChangelogOverlay() {
  const latest = CHANGELOG_ENTRIES.slice(0, 3);
  const latestKey = latest[0] ? `${latest[0].date}-${latest[0].title}` : "";
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(DISMISS_KEY) === latestKey;
    } catch {
      dismissed = false;
    }
    const timer = window.setTimeout(() => {
      setOpen(!dismissed);
      setReady(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [latestKey]);

  if (!ready || latest.length === 0) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed top-5 left-5 z-40 sm:top-auto sm:bottom-5 inline-flex items-center gap-2 rounded-full bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_14px_36px_rgba(0,0,0,0.35)] ring-1 ring-white/15 dark:bg-white dark:text-zinc-900"
      >
        <span aria-hidden className="h-2 w-2 rounded-full bg-red-600" />
        What&apos;s new
      </button>
    );
  }

  return (
    <aside
      aria-label="Latest Postbeam updates"
      className="fixed top-5 left-5 z-40 sm:top-auto sm:bottom-5 w-[min(340px,calc(100vw-2.5rem))] rounded-3xl border border-zinc-900/10 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-zinc-950"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-white">
          What&apos;s new
        </h2>
        <button
          type="button"
          aria-label="Close what's new"
          onClick={() => {
            setOpen(false);
            try {
              window.localStorage.setItem(DISMISS_KEY, latestKey);
            } catch {
              // Storage unavailable; closing still works for this visit.
            }
          }}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <ul className="mt-3 space-y-3">
        {latest.map((entry) => (
          <li key={`${entry.date}-${entry.title}`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              {entry.date}
              <span className={`ml-2 rounded-full px-2 py-0.5 normal-case tracking-normal ${entry.tag === "New" ? "bg-red-600/10 text-red-700 dark:text-red-300" : "bg-violet-600/10 text-violet-700 dark:text-violet-300"}`}>
                {entry.tag}
              </span>
            </p>
            <p className="mt-0.5 text-sm font-semibold leading-snug text-zinc-900 dark:text-white">
              {entry.title}
            </p>
          </li>
        ))}
      </ul>
      <Link
        href="/changelog"
        className="mt-4 inline-flex text-sm font-semibold text-red-600 hover:text-red-500 dark:text-red-400"
      >
        View all updates →
      </Link>
    </aside>
  );
}
