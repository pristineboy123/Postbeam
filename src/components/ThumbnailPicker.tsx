"use client";

import { useEffect, useRef, useState } from "react";
import { processThumbnail, THUMBNAIL_ACCEPT } from "@/lib/thumbnail";
import { formatBytes } from "@/lib/store";

/**
 * One optional thumbnail for the whole post — uploaded once, applied to
 * every selected platform that accepts a custom cover image.
 */
export default function ThumbnailPicker({
  value,
  onChange,
  onError,
  label = "Thumbnail (optional)",
}: {
  value: File | null;
  onChange: (file: File | null) => void;
  onError: (message: string) => void;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!value) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(value);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await processThumbnail(file));
    } catch (e) {
      onError(e instanceof Error ? e.message : "That thumbnail could not be used.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <p className="mb-1 text-xs text-zinc-600 dark:text-zinc-400">{label}</p>
      <input
        ref={inputRef}
        type="file"
        accept={THUMBNAIL_ACCEPT}
        className="hidden"
        onChange={(e) => {
          void handle(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {value && preview ? (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-zinc-900/10 p-3 dark:border-white/10">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
          <img
            src={preview}
            alt="Thumbnail preview"
            className="h-24 w-auto max-w-[180px] rounded-lg object-cover"
          />
          <div className="min-w-0 flex-1 text-sm text-zinc-600 dark:text-zinc-400">
            <p className="truncate font-medium text-zinc-900 dark:text-white">
              Thumbnail ready · {formatBytes(value.size)}
            </p>
            <p className="mt-1 text-xs leading-relaxed">
              Sent to every selected platform that accepts a custom cover
              (YouTube, Facebook). TikTok and Instagram pick the cover from
              the video itself, so they ignore uploaded images.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-xs text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => onChange(null)}
                className="rounded-lg border border-red-400/30 px-3 py-1.5 text-xs text-red-600 transition hover:bg-red-400/10 dark:text-red-400"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-900/20 px-6 py-5 text-sm text-zinc-600 transition hover:border-violet-500/50 hover:bg-violet-500/5 disabled:opacity-50 dark:border-white/20 dark:text-zinc-400"
        >
          🖼 {busy ? "Preparing thumbnail…" : "Upload a thumbnail — used on every selected platform"}
        </button>
      )}
    </div>
  );
}
