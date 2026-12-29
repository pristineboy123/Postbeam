"use client";

import { useEffect } from "react";
import PlatformIcon from "@/components/PlatformIcon";
import {
  CONNECT_HREFS,
  type PlatformIssue,
} from "@/lib/platformConnections";
import { platformInfo, type PlatformId } from "@/lib/types";

interface Props {
  /** Selected platforms that cannot publish yet, with the reason each. */
  issues: PlatformIssue[];
  /** Automatically uncheck one platform (parent removes it from selection). */
  onUncheck: (id: PlatformId) => void;
  onClose: () => void;
  /** Choose Facebook profile manual-share instead of a Page. */
  onUseFacebookProfile?: () => void;
}

function issueCopy(issue: PlatformIssue) {
  const name = platformInfo(issue.id).name;
  switch (issue.kind) {
    case "facebook-choose-page":
      return {
        heading: "Choose your Facebook Page",
        status: issue.accountName
          ? `Connected as ${issue.accountName} · ${issue.pageCount ?? "Several"} Pages`
          : `Connected · ${issue.pageCount ?? "Several"} Pages`,
        body: "Your Facebook account has more than one Page and no posting Page is chosen. Pick a Page in Accounts for automatic posting, use your profile with manual share instead, or uncheck Facebook.",
        actionLabel: "Choose Page in Accounts",
        actionHref: "/accounts",
      };
    case "reconnect":
      return {
        heading: `${name} needs reconnecting`,
        status: "Connection expired",
        body: `Your ${name} connection expired or was revoked, so Postbeam cannot post there right now. Reconnect it, or uncheck it and continue without it.`,
        actionLabel: `Reconnect ${name}`,
        actionHref: CONNECT_HREFS[issue.id] ?? "/accounts",
      };
    default:
      return {
        heading: `${name} has not been connected`,
        status: "Not connected",
        body: `You checkmarked ${name}, but no ${name} account is linked to Postbeam yet. Connect it, or uncheck it and continue without it.`,
        actionLabel: `Connect ${name}`,
        actionHref: CONNECT_HREFS[issue.id] ?? "/accounts",
      };
  }
}

/**
 * Shown when the member tries to post/schedule to a checkmarked platform
 * that cannot publish yet: fix the exact problem (connect, reconnect, add
 * a Facebook Page, choose a posting Page), or uncheck it and continue.
 */
export default function UnconnectedPlatformModal({
  issues,
  onUncheck,
  onClose,
  onUseFacebookProfile,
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

  if (issues.length === 0) return null;
  const heading =
    issues.length === 1
      ? issueCopy(issues[0]).heading
      : "Some selected platforms need attention";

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
            {issues.length > 1 && (
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                You checkmarked these platforms, but each one needs a step
                before Postbeam can post there. Fix each one, or uncheck it
                and continue without it.
              </p>
            )}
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
          {issues.map((issue) => {
            const platform = platformInfo(issue.id);
            const copy = issueCopy(issue);
            return (
              <li
                key={issue.id}
                className="rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex items-center gap-3">
                  <PlatformIcon id={issue.id} size={36} />
                  <p className="min-w-0 flex-1 text-sm font-semibold text-zinc-900 dark:text-white">
                    {platform.name}
                    <span className="block text-xs font-normal text-zinc-500 dark:text-zinc-400">
                      {copy.status}
                    </span>
                  </p>
                </div>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                  {copy.body}
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <a
                    href={copy.actionHref}
                    className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-red-500"
                  >
                    {copy.actionLabel}
                  </a>
                  {issue.kind === "facebook-choose-page" && onUseFacebookProfile && (
                    <button
                      type="button"
                      onClick={onUseFacebookProfile}
                      className="flex-1 rounded-xl border border-zinc-900/15 px-4 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
                    >
                      Use profile (manual share)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onUncheck(issue.id)}
                    className="flex-1 rounded-xl border border-zinc-900/15 px-4 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
                  >
                    Uncheck {platform.name}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {issues.length > 1 && (
          <button
            type="button"
            onClick={() => issues.forEach((issue) => onUncheck(issue.id))}
            className="mt-4 w-full rounded-xl border border-zinc-900/15 px-4 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
          >
            Uncheck all and continue
          </button>
        )}
      </div>
    </div>
  );
}
