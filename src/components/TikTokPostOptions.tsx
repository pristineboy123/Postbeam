"use client";

import { useEffect, useState } from "react";
import {
  tiktokPrivacyLabel, validateTikTokOptions, type TikTokPostOptions,
} from "@/lib/tiktokOptions";

export interface TikTokCreatorInfo {
  nickname: string;
  avatarUrl: string | null;
  privacyLevelOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxVideoPostDurationSec: number | null;
}

export const EMPTY_TIKTOK_OPTIONS: TikTokPostOptions = {
  privacyLevel: "",
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  commercialDisclosure: false,
  yourBrand: false,
  brandedContent: false,
};

/**
 * TikTok audit posting-screen section (Content Sharing Guidelines):
 * creator nickname, privacy dropdown with no default, comment/duet/stitch
 * toggles off by default and greyed out when the creator disabled them in
 * TikTok, commercial disclosure off by default.
 */
export default function TikTokPostOptionsPanel({
  value, onChange,
}: {
  value: TikTokPostOptions;
  onChange: (next: TikTokPostOptions) => void;
}) {
  const [creator, setCreator] = useState<TikTokCreatorInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tiktok/creator-info", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          creator?: TikTokCreatorInfo; error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.creator) {
          setError(data.error ?? "Connect TikTok in Accounts first, then choose your TikTok posting settings here.");
        } else {
          setCreator(data.creator);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load your TikTok creator settings — check your connection and reopen this page.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const problem = creator ? validateTikTokOptions(value) : null;
  const toggleClass = "flex items-center justify-between gap-3 rounded-xl border border-zinc-900/10 px-3.5 py-2.5 text-sm dark:border-white/10";
  const checkboxClass = "h-5 w-5 shrink-0 accent-red-600 disabled:opacity-40";

  function interactionRow(
    label: string,
    key: "allowComment" | "allowDuet" | "allowStitch",
    disabledByCreator: boolean,
  ) {
    return (
      <label className={`${toggleClass} ${disabledByCreator ? "opacity-50" : ""}`}>
        <span className="text-zinc-800 dark:text-zinc-200">
          Allow {label}
          {disabledByCreator && (
            <span className="block text-xs text-zinc-500">
              Turned off in your TikTok settings
            </span>
          )}
        </span>
        <input
          type="checkbox"
          className={checkboxClass}
          disabled={disabledByCreator}
          checked={!disabledByCreator && value[key]}
          onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
        />
      </label>
    );
  }

  return (
    <div className="mt-4 rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <p className="text-sm font-semibold text-zinc-900 dark:text-white">
        TikTok posting settings
      </p>
      {loading ? (
        <p className="mt-2 text-sm text-zinc-500">Loading your TikTok creator settings…</p>
      ) : error || !creator ? (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{error}</p>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-3">
            {creator.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- avatar from TikTok
              <img src={creator.avatarUrl} alt="" width={40} height={40} referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-full object-cover" />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-600/15 font-bold text-red-600 dark:text-red-400">
                {creator.nickname.charAt(0).toUpperCase()}
              </div>
            )}
            <p className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
              Posting to TikTok as{" "}
              <strong className="text-zinc-900 dark:text-white">{creator.nickname}</strong>
            </p>
          </div>

          <label className="mb-1 mt-4 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="tiktok-privacy">
            Who can see this post on TikTok?
          </label>
          <select
            id="tiktok-privacy"
            value={value.privacyLevel}
            onChange={(e) => onChange({ ...value, privacyLevel: e.target.value })}
            className="w-full rounded-xl border border-zinc-900/10 bg-white px-4 py-3 text-sm text-zinc-900 outline-none transition focus:border-red-500/60 dark:border-white/10 dark:bg-zinc-900 dark:text-white"
          >
            <option value="" disabled>Choose who can see this post</option>
            {creator.privacyLevelOptions.map((option) => (
              <option key={option} value={option}>{tiktokPrivacyLabel(option)}</option>
            ))}
          </select>

          <div className="mt-3 space-y-2">
            {interactionRow("comments", "allowComment", creator.commentDisabled)}
            {interactionRow("Duet", "allowDuet", creator.duetDisabled)}
            {interactionRow("Stitch", "allowStitch", creator.stitchDisabled)}
          </div>

          <label className={`${toggleClass} mt-3`}>
            <span className="text-zinc-800 dark:text-zinc-200">
              Commercial content disclosure
              <span className="block text-xs text-zinc-500">
                This video promotes yourself, a brand, product or service
              </span>
            </span>
            <input
              type="checkbox"
              className={checkboxClass}
              checked={value.commercialDisclosure}
              onChange={(e) => onChange({
                ...value,
                commercialDisclosure: e.target.checked,
                yourBrand: e.target.checked ? value.yourBrand : false,
                brandedContent: e.target.checked ? value.brandedContent : false,
              })}
            />
          </label>
          {value.commercialDisclosure && (
            <div className="mt-2 space-y-2">
              <label className={toggleClass}>
                <span className="text-zinc-800 dark:text-zinc-200">
                  Your brand
                  <span className="block text-xs text-zinc-500">You are promoting yourself or your own business</span>
                </span>
                <input type="checkbox" className={checkboxClass} checked={value.yourBrand}
                  onChange={(e) => onChange({ ...value, yourBrand: e.target.checked })} />
              </label>
              <label className={toggleClass}>
                <span className="text-zinc-800 dark:text-zinc-200">
                  Branded content
                  <span className="block text-xs text-zinc-500">You are promoting a third party — cannot be private</span>
                </span>
                <input type="checkbox" className={checkboxClass} checked={value.brandedContent}
                  onChange={(e) => onChange({ ...value, brandedContent: e.target.checked })} />
              </label>
              <p className="text-xs leading-relaxed text-zinc-500">
                TikTok will label this video as promotional content
                {value.brandedContent ? " / paid partnership" : ""}.
              </p>
            </div>
          )}
          {problem && (
            <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">{problem}</p>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
            By posting, you agree to TikTok&apos;s Music Usage Confirmation.
            Until TikTok&apos;s Content Posting audit passes, TikTok only
            allows private (Only me) posts to private accounts.
          </p>
        </>
      )}
    </div>
  );
}
