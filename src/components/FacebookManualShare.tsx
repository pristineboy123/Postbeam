"use client";

import { useState } from "react";
import { manualShareCaption } from "@/lib/facebookDestination";
import type { ScheduledPost } from "@/lib/types";

/**
 * Facebook profile manual-share package. Meta does not allow apps to
 * auto-post personal profiles, so the member shares it themselves:
 * Web Share with the video file where supported, otherwise download +
 * copy caption + open Facebook. Nothing is marked posted here.
 */
export default function FacebookManualShare({
  post,
  file,
  onResolved,
}: {
  post: Pick<ScheduledPost, "id" | "title" | "caption" | "videoName" | "videoSize">;
  /** Local file (Post now, before/without server package). */
  file?: File | null;
  onResolved?: (action: "shared" | "dismissed") => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const captionText = manualShareCaption(post.title, post.caption);
  const downloadUrl = `/api/posts/${encodeURIComponent(post.id)}/manual-share?download=1`;
  const isServerPackage = post.id.startsWith("srv_");

  async function videoFile(): Promise<File> {
    if (file) return file;
    const res = await fetch(downloadUrl, { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load the stored video.");
    const blob = await res.blob();
    return new File([blob], post.videoName ?? "video.mp4", {
      type: blob.type || "video/mp4",
    });
  }

  async function share() {
    setBusy("Preparing share…");
    setNote(null);
    try {
      const f = await videoFile();
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (nav.share && nav.canShare?.({ files: [f] })) {
        await nav.share({ files: [f], title: post.title, text: captionText });
        setNote("Share sheet opened — pick Facebook, post it, then tap Mark shared.");
      } else {
        setNote("This browser cannot share the video file directly — use Download video + Copy caption below.");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        setNote("Share cancelled — the package is still here when you are ready.");
      } else {
        setNote(e instanceof Error ? e.message : "Share failed — use Download video below.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(captionText);
      setNote("Caption copied — paste it into your Facebook post.");
    } catch {
      setNote("Copy was blocked by your browser — long-press the caption text to copy it.");
    }
  }

  async function resolve(action: "shared" | "dismissed") {
    if (!isServerPackage) {
      onResolved?.(action);
      return;
    }
    setBusy(action === "shared" ? "Marking shared…" : "Dismissing…");
    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(post.id)}/manual-share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error("Could not update this post.");
      window.dispatchEvent(new Event("pristine-posts-changed"));
      onResolved?.(action);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not update this post.");
    } finally {
      setBusy(null);
    }
  }

  const btn =
    "rounded-xl border border-zinc-900/15 px-3.5 py-2 text-xs font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5 disabled:opacity-60";

  return (
    <div className="mt-3 rounded-xl border border-sky-400/30 bg-sky-400/[0.07] p-4">
      <p className="text-sm font-semibold text-zinc-900 dark:text-white">
        Facebook profile — ready to share manually
      </p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
        Meta does not allow apps to auto-post to personal profiles, so this
        is <strong>not posted yet</strong>. Share the video to Facebook
        yourself, then tap Mark shared.
      </p>
      <p className="mt-2 whitespace-pre-line break-words rounded-lg bg-zinc-900/[0.04] p-2.5 text-xs text-zinc-700 dark:bg-white/[0.04] dark:text-zinc-300">
        {captionText}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void share()} disabled={busy !== null}
          className="rounded-xl bg-[#1877f2] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1667d2] disabled:opacity-60">
          Share video
        </button>
        {isServerPackage && (
          <a href={downloadUrl} className={btn}>Download video</a>
        )}
        <button type="button" onClick={() => void copyCaption()} className={btn}>
          Copy caption
        </button>
        <a href="https://www.facebook.com/" target="_blank" rel="noreferrer" className={btn}>
          Open Facebook
        </a>
        <button type="button" onClick={() => void resolve("shared")} disabled={busy !== null}
          className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60">
          Mark shared
        </button>
        <button type="button" onClick={() => void resolve("dismissed")} disabled={busy !== null} className={btn}>
          Dismiss
        </button>
      </div>
      {(busy || note) && (
        <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400" role="status">
          {busy ?? note}
        </p>
      )}
    </div>
  );
}
