"use client";

import { useEffect } from "react";
import PlatformIcon from "@/components/PlatformIcon";
import { CONNECT_HREFS } from "@/lib/platformConnections";
import { platformInfo, type PlatformId } from "@/lib/types";

interface Props {
  /** Selected platforms that are not connected yet. */
  platforms: PlatformId[];
  /** Automatically uncheck one platform (parent removes it from selection). */
  onUncheck: (id: PlatformId) => void;
  onClose: () => void;
}

/**
 * Shown when the member tries to post/schedule to a checkmarked platform
 * that has not been connected: connect it, or uncheck it and continue.
 */
export default function UnconnectedPlatformModal({
  platforms,
  onUncheck,
  onClose,
}: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  if (platforms.length === 0) return null;
  const names = platforms.map((id) => platformInfo(id).name);
  const heading =
    platforms.length === 1
      ? `${names[0]} has not been connected`
      : "Some selected platforms are not connected";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-zinc-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
              {heading}
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {platforms.length === 1
                ? `You checkmarked ${names[0]}, but no ${names[0]} account is linked to Postbeam yet. Connect it, or uncheck it and continue without it.`
                : "You checkmarked these platforms, but they are not linked to Postbeam yet. Connect each one, or uncheck it and continue without it."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-full p-1.5 text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            ✕
          </button>
        </div>

        <ul className="mt-5 space-y-3">
          {platforms.map((id) => {
            const platform = platformInfo(id);
            return (
              <li
                key={id}
                className="rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex items-center gap-3">
                  <PlatformIcon id={id} size={36} />
                  <p className="min-w-0 flex-1 text-sm font-semibold text-zinc-900 dark:text-white">
                    {platform.name}
                    <span className="block text-xs font-normal text-zinc-500 dark:text-zinc-400">
                      Not connected
                    </span>
                  </p>
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <a
                    href={CONNECT_HREFS[id] ?? "/accounts"}
                    className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-red-500"
                  >
                    Connect {platform.name}
                  </a>
                  <button
                    type="button"
                    onClick={() => onUncheck(id)}
                    className="flex-1 rounded-xl border border-zinc-900/15 px-4 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
                  >
                    Uncheck {platform.name}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {platforms.length > 1 && (
          <button
            type="button"
            onClick={() => platforms.forEach(onUncheck)}
            className="mt-4 w-full rounded-xl border border-zinc-900/15 px-4 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
          >
            Uncheck all and continue
          </button>
        )}
      </div>
    </div>
  );
}
