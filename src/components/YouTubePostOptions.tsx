"use client";

import type { YouTubePostOptions } from "@/lib/youtubeOptions";
import { MAX_VIDEO_UPLOAD_LABEL } from "@/lib/useVideoDrop";

const inputClass =
  "w-full rounded-xl border border-zinc-900/10 bg-white px-4 py-3 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-red-500/60 dark:border-white/10 dark:bg-zinc-900 dark:text-white";
const labelClass = "mb-1 block text-xs text-zinc-600 dark:text-zinc-400";

/** YouTube description / tags / format / privacy, shown in Create + Bulk. */
export default function YouTubePostOptionsPanel({
  value,
  onChange,
  idPrefix = "youtube",
}: {
  value: YouTubePostOptions;
  onChange: (next: YouTubePostOptions) => void;
  idPrefix?: string;
}) {
  return (
    <div className="mt-4 rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <p className="text-sm font-semibold text-zinc-900 dark:text-white">
        YouTube settings
      </p>

      <label className={`${labelClass} mt-4`} htmlFor={`${idPrefix}-description`}>
        Description
      </label>
      <textarea
        id={`${idPrefix}-description`}
        value={value.description}
        onChange={(e) => onChange({ ...value, description: e.target.value })}
        placeholder="What is this video about? Leave blank to use your caption."
        rows={3}
        maxLength={5000}
        className={`${inputClass} resize-none`}
      />

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-tags`}>
            Tags (comma separated)
          </label>
          <input
            id={`${idPrefix}-tags`}
            type="text"
            value={value.tags}
            onChange={(e) => onChange({ ...value, tags: e.target.value })}
            placeholder="shorts, animation, storytime"
            className={inputClass}
          />
        </div>

        <div>
          <span className={labelClass}>Format</span>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="YouTube format">
            {(
              [
                ["shorts", "📱 Shorts"],
                ["long", "🎬 Long-form"],
              ] as const
            ).map(([format, label]) => (
              <button
                key={format}
                type="button"
                role="radio"
                aria-checked={value.format === format}
                onClick={() => onChange({ ...value, format })}
                className={`rounded-xl border px-3 py-3 text-sm font-medium transition ${
                  value.format === format
                    ? "border-red-500 bg-red-500/10 text-zinc-900 dark:text-white"
                    : "border-zinc-900/15 text-zinc-500 hover:border-red-500/50 dark:border-white/15"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {value.format === "shorts"
              ? "Vertical, up to 3 minutes. Postbeam adds #Shorts for you."
              : "Regular YouTube video, any length."}
          </p>
        </div>

        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-privacy`}>
            Privacy
          </label>
          <select
            id={`${idPrefix}-privacy`}
            value={value.privacy}
            onChange={(e) =>
              onChange({ ...value, privacy: e.target.value as YouTubePostOptions["privacy"] })
            }
            className={inputClass}
          >
            <option value="public">Public</option>
            <option value="unlisted">Unlisted (anyone with link)</option>
            <option value="private">Private (only me)</option>
          </select>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
        YouTube uploads are limited to {MAX_VIDEO_UPLOAD_LABEL} per video.
        Until Google audits Postbeam, YouTube may keep API-uploaded videos
        private even if you pick Public.
      </p>
    </div>
  );
}
