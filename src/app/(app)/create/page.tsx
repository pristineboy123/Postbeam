"use client";

/**
 * create/page.tsx — the "Create post" page, shown at "/create".
 *
 * This is a form. In React, form inputs are usually "controlled":
 * each input's value lives in a state variable (useState), and
 * typing updates that variable. When the user clicks a button,
 * we read all the variables and build one ScheduledPost object.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { useToasts } from "@/components/Toasts";
import {
  addTemplate,
  deleteTemplate,
  loadTemplates,
  renameTemplate,
  TEMPLATES_CHANGED_EVENT,
  type CaptionTemplate,
} from "@/lib/templates";
import PlatformIcon from "@/components/PlatformIcon";
import { addPost, formatBytes, newPostId } from "@/lib/store";
import { suggestTitlesAndTags, type Suggestions } from "@/lib/suggest";
import { recommendBestTimes, type BestTimeSlot } from "@/lib/bestTime";
import { getBestTimeInsights } from "@/lib/analytics";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";
import { PLATFORMS, type PlatformId, type PostStatus } from "@/lib/types";
import { planIncludes, planNeededFor } from "@/lib/plan";
import { usePlan } from "@/lib/usePlan";
import { useUpgradePrompt } from "@/components/UpgradeModal";
import { publishToFacebook, publishToTikTok, publishToYouTube } from "@/lib/publish";
import {
  isVideoFile,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
  useVideoDrop,
  VIDEO_ACCEPT,
} from "@/lib/useVideoDrop";

/** Loading lines Beam shows while "thinking" (see suggest.ts). */
const SUGGEST_STEPS = [
  "Reading your video…",
  "Finding the hook…",
  "Writing titles…",
];

/** Default schedule time: tomorrow at 12:00, in the format the
 *  <input type="datetime-local"> expects ("2026-12-21T12:00"). */
function defaultScheduleValue(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(12, 0, 0, 0);
  // toISOString is UTC; we need local time, so build it manually.
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ISO moment → the "2026-12-21T12:00" value the date input expects,
 *  in the browser's local timezone (same instant, local display). */
function toScheduleValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Remember that Beam suggestions were tried (for onboarding tips). */
function markSuggestionsTried() {
  try {
    window.localStorage.setItem("postbeam-tried-suggestions", "1");
  } catch {
    // Storage can be unavailable (private mode) — never block the form.
  }
}

export default function CreatePostPage() {
  const router = useRouter();
  const { toast } = useToasts();
  const posts = usePosts();
  const profile = useProfile();
  const planId = usePlan();
  const { promptIfLocked } = useUpgradePrompt();

  // --- Form state -------------------------------------------------
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [firstComment, setFirstComment] = useState("");

  // Caption templates (saved in this browser, lib/templates.ts).
  const [templates, setTemplates] = useState<CaptionTemplate[]>([]);
  const [templateName, setTemplateName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  useEffect(() => {
    const refresh = () => setTemplates(loadTemplates());
    refresh();
    window.addEventListener(TEMPLATES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(TEMPLATES_CHANGED_EVENT, refresh);
  }, []);
  const [platforms, setPlatforms] = useState<PlatformId[]>([
    "youtube",
    "tiktok",
    "instagram",
  ]);
  const [mode, setMode] = useState<"now" | "schedule">("schedule");
  const [scheduleValue, setScheduleValue] = useState("");
  // Fill in "tomorrow at 12:00" once the page loads in the browser
  // (reading the current time during pre-render is not allowed).
  useEffect(() => {
    // Calendar "Add post to this day" links here as /create?date=2026-12-21.
    // Read it from the URL in the browser and prefill that day at 12:00.
    const param = new URLSearchParams(window.location.search).get("date");
    if (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) {
      const [y, m, d] = param.split("-").map(Number);
      const check = new Date(y, m - 1, d);
      if (
        check.getFullYear() === y &&
        check.getMonth() === m - 1 &&
        check.getDate() === d
      ) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- URL only exists in the browser
        setScheduleValue(`${param}T12:00`);
        setMode("schedule");
        return;
      }
    }
    setScheduleValue(defaultScheduleValue());
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);

  // The chosen video file and a temporary preview URL for it.
  // URL.createObjectURL makes a local link the <video> tag can play
  // without uploading anything anywhere.
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- Beam suggestions state ------------------------------------
  const [suggesting, setSuggesting] = useState(false);
  const [suggestStep, setSuggestStep] = useState(0);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [suggestVariant, setSuggestVariant] = useState(0);
  const [suggestNote, setSuggestNote] = useState<string | null>(null);
  const [copiedTags, setCopiedTags] = useState(false);
  const suggestTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Stop any pending suggestion timers if the page closes.
  useEffect(() => {
    const timers = suggestTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  // Free the preview URL when it changes or the page closes,
  // otherwise the browser keeps the file in memory.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleFile(file: File | undefined) {
    if (!file) return;
    if (!isVideoFile(file)) {
      toast("That file is not a video — drop an MP4 or MOV instead.", "error");
      return;
    }
    if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
      toast(
        `That video is over the ${MAX_VIDEO_UPLOAD_LABEL} upload limit.`,
        "error",
      );
      return;
    }
    setVideoFile(file);
    setDuration(null);
    setSuggestions(null);
    setSuggestVariant(0);
    setPreviewUrl(URL.createObjectURL(file));
    // If the title is empty, suggest one from the file name.
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    }
  }

  // Drag & drop: drop a video anywhere on the Video section —
  // onto the empty upload box, or onto the preview to replace it.
  const { isDragging, dropHandlers } = useVideoDrop({
    onFiles: (files) => {
      handleFile(files[0]);
      if (files.length > 1) {
        toast("Only the first video was used — this page takes one video.", "info");
      }
    },
    onInvalid: () =>
      toast("That file is not a video — drop an MP4 or MOV instead.", "error"),
  });

  function togglePlatform(id: PlatformId) {
    // Removing always works; adding a platform the plan lacks
    // (or a coming-soon one) pops the upgrade/coming-soon modal.
    if (promptIfLocked(id, platforms.includes(id))) return;
    setPlatforms((current) =>
      current.includes(id)
        ? current.filter((p) => p !== id)
        : [...current, id],
    );
  }

  /**
   * Ask Beam for title + hashtag suggestions.
   * The engine itself is instant (src/lib/suggest.ts); the short
   * loading steps just make it feel like Beam is thinking, and
   * give the user a moment to read what is happening.
   */
  function runSuggest(variant: number) {
    if (!videoFile && !title.trim()) {
      setSuggestNote("Upload a video first — or type a few words as the title — then Beam can suggest.");
      return;
    }
    markSuggestionsTried();
    setSuggestNote(null);
    setCopiedTags(false);
    setSuggesting(true);
    setSuggestStep(0);
    suggestTimers.current.forEach(clearTimeout);
    suggestTimers.current = [
      setTimeout(() => setSuggestStep(1), 450),
      setTimeout(() => setSuggestStep(2), 900),
      setTimeout(() => {
        setSuggestions(
          suggestTitlesAndTags({
            fileName: videoFile?.name ?? null,
            // If the title is just the auto-filled file name, let the
            // engine read the file name itself instead of double-counting.
            title,
            caption,
            platforms,
            durationSeconds: duration,
            variant,
          }),
        );
        setSuggestVariant(variant);
        setSuggesting(false);
      }, 1300),
    ];
  }

  /** Append suggested hashtags to the caption, skipping duplicates. */
  function addTagsToCaption() {
    if (!suggestions) return;
    const existing = new Set(caption.toLowerCase().split(/\s+/));
    const fresh = suggestions.hashtags.filter(
      (t) => !existing.has(t.toLowerCase()),
    );
    if (fresh.length === 0) return;
    setCaption((c) => `${c.trim()}${c.trim() ? "\n" : ""}${fresh.join(" ")}`);
  }

  async function copyTags() {
    if (!suggestions) return;
    markSuggestionsTried();
    try {
      await navigator.clipboard.writeText(suggestions.hashtags.join(" "));
      setCopiedTags(true);
      toast("Hashtags copied");
    } catch {
      setCopiedTags(false);
      toast("Could not copy — your browser blocked it", "error");
    }
  }

  // --- Caption templates -------------------------------------------
  function insertTemplate(template: CaptionTemplate) {
    setCaption((c) => (c.trim() ? `${c.trim()}\n${template.text}` : template.text));
    toast(`Template “${template.name}” inserted`);
  }

  function saveCaptionAsTemplate() {
    if (!caption.trim()) return;
    const name = templateName.trim() || "Untitled template";
    setTemplates(addTemplate(name, caption.trim()));
    setTemplateName("");
    toast(`Template “${name}” saved`);
  }

  function confirmRename(id: string) {
    setTemplates(renameTemplate(id, renameValue));
    setRenamingId(null);
    toast("Template renamed");
  }

  function removeTemplate(template: CaptionTemplate) {
    setTemplates(deleteTemplate(template.id));
    toast(`Template “${template.name}” deleted`, "info");
  }

  /** Validate, really publish on Post now, save, go to dashboard. */
  async function save(status: PostStatus) {
    if (!title.trim()) {
      setError("Give your post a title first.");
      return;
    }
    if (platforms.length === 0) {
      setError("Pick at least one platform.");
      return;
    }
    if (status === "scheduled" && !scheduleValue) {
      setError("Pick a date and time to schedule for.");
      return;
    }
    setError(null);
    if (status === "posted") {
      if (!videoFile) { setError("Pick a video file first — Post now uploads it for real."); return; }
      const results: string[] = []; const failures: string[] = [];
      setPublishing("Posting…");
      try {
        if (platforms.includes("youtube")) {
          try { const url = await publishToYouTube(videoFile, title.trim(), caption.trim(), setPublishing); results.push(`YouTube ✓ ${url}`); }
          catch (e) { failures.push(`YouTube: ${e instanceof Error ? e.message : "failed"}`); }
        }
        if (platforms.includes("tiktok")) {
          try { await publishToTikTok(videoFile, caption.trim() ? `${title.trim()} ${caption.trim()}` : title.trim(), setPublishing); results.push("TikTok ✓ (private until audit)"); }
          catch (e) { failures.push(`TikTok: ${e instanceof Error ? e.message : "failed"}`); }
        }
        if (platforms.includes("facebook")) {
          try { const page = await publishToFacebook(videoFile, title.trim(), caption.trim(), setPublishing); results.push(`Facebook ✓ ${page}`); }
          catch (e) { failures.push(`Facebook: ${e instanceof Error ? e.message : "failed"}`); }
        }
        if (platforms.includes("instagram")) failures.push("Instagram: needs cloud video hosting + Meta App Review — not posted there yet.");
      } finally { setPublishing(null); }
      if (results.length === 0) { setError(failures.join(" ") || "Nothing was posted."); return; }
      if (failures.length) setError(failures.join(" "));
      toast(results.join(" · "));
    }

    addPost({
      id: newPostId(),
      title: title.trim(),
      caption: caption.trim(),
      firstComment: firstComment.trim() || undefined,
      platforms,
      status,
      scheduledAt:
        status === "draft"
          ? null
          : status === "posted"
            ? new Date().toISOString()
            : new Date(scheduleValue).toISOString(),
      createdAt: new Date().toISOString(),
      videoName: videoFile?.name ?? null,
      videoSize: videoFile?.size ?? null,
    });

    toast(
      status === "draft"
        ? "Draft saved"
        : status === "scheduled"
          ? "Post scheduled"
          : "Posted for real — see results above",
    );
    router.push(status === "scheduled" ? "/calendar" : "/dashboard");
  }

  // Beam's best-time recommendation for the picked platforms.
  // Recomputed when platforms/history/timezone change; "now" is
  // read in the browser only (posts load after mount), so this
  // is safe during pre-render — empty history simply means the
  // first paint uses platform peaks alone.
  // "Now" only exists in the browser (Next.js pre-render rule),
  // so recommendations appear right after the page loads.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only clock
    setNow(new Date());
  }, []);
  // Instant recommendation from platform peaks + history…
  const peakTimes = useMemo(
    () =>
      now
        ? recommendBestTimes({
            platforms,
            posts,
            timezone: profile.timezone,
            now,
          })
        : null,
    [platforms, posts, profile.timezone, now],
  );
  // …then the pre-installed analytics system checks connected
  // channels. Today none are connected, so peaks stay. The day
  // an API connects, this automatically upgrades the card to
  // real channel analytics — no new build needed.
  const [channelTimes, setChannelTimes] = useState<typeof peakTimes>(null);
  useEffect(() => {
    if (!now) return;
    let cancelled = false;
    getBestTimeInsights({
      platforms,
      posts,
      timezone: profile.timezone,
      now,
    })
      .then(({ result }) => {
        if (!cancelled && result.source === "channel-analytics") {
          setChannelTimes(result);
        }
      })
      .catch(() => {
        // Analytics must never break scheduling; peaks already show.
      });
    return () => {
      cancelled = true;
    };
  }, [platforms, posts, profile.timezone, now]);
  const bestTimes = channelTimes ?? peakTimes;
  const [usedSlot, setUsedSlot] = useState<string | null>(null);

  function applySlot(slot: BestTimeSlot) {
    setMode("schedule");
    setScheduleValue(toScheduleValue(slot.at));
    setUsedSlot(slot.at);
    setError(null);
  }

  const inputClass =
    "w-full rounded-xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] px-4 py-3 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 outline-none transition focus:border-violet-500/60";

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Create post"
          subtitle="Upload a video, write the caption, pick platforms, then post now or schedule it."
        />
        <Link
          href="/create/bulk"
          className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
        >
          Bulk upload →
        </Link>
      </div>

      <div className="space-y-6">
        {/* 1 — Video upload (click to browse, or drag & drop) */}
        <section
          {...dropHandlers}
          className={`relative rounded-2xl border bg-zinc-900/[0.03] p-5 transition dark:bg-white/[0.03] ${
            isDragging
              ? "border-violet-500/70 ring-4 ring-violet-500/15"
              : "border-zinc-900/10 dark:border-white/10"
          }`}
        >
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">1. Video</h2>
          <input
            ref={fileInputRef}
            type="file"
            accept={VIDEO_ACCEPT}
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = ""; // allow re-picking the same file
            }}
          />
          {previewUrl ? (
            <div className="relative">
              <video
                src={previewUrl}
                controls
                onLoadedMetadata={(e) =>
                  setDuration(e.currentTarget.duration || null)
                }
                className="mx-auto max-h-[420px] w-auto rounded-xl bg-black"
              />
              {isDragging && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl border-2 border-dashed border-violet-400 bg-violet-600/25 backdrop-blur-[1px]">
                  <span className="rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg">
                    Drop to replace this video
                  </span>
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-600 dark:text-zinc-400">
                <span>
                  {videoFile?.name}
                  {videoFile ? ` · ${formatBytes(videoFile.size)}` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg border border-zinc-900/10 dark:border-white/10 px-3 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-900/5 dark:hover:bg-white/5"
                >
                  Choose a different video
                </button>
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                Tip: you can also drag a new video onto this box to replace it.
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload a video — drag and drop, or click to browse"
              className={`flex w-full flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition ${
                isDragging
                  ? "border-violet-400 bg-violet-500/15"
                  : "border-zinc-900/20 hover:border-violet-500/50 hover:bg-violet-500/5 dark:border-white/20"
              }`}
            >
              <span
                className={`text-3xl transition-transform ${isDragging ? "scale-125" : ""}`}
                aria-hidden
              >
                ⬆
              </span>
              <span className="mt-2 font-medium text-zinc-900 dark:text-white">
                {isDragging ? "Drop your video here" : "Drag & drop your video here"}
              </span>
              <span className="mt-1 text-sm text-zinc-500">
                {isDragging
                  ? "Let go and Postbeam will load the preview"
                  : `or click to browse — MP4 or MOV up to ${MAX_VIDEO_UPLOAD_LABEL}, vertical 9:16 works best for Shorts / TikTok / Reels`}
              </span>
            </button>
          )}
          <p className="mt-3 text-xs text-zinc-500">
            MVP note: the preview plays from your computer and only the file
            name is saved. Real upload to cloud storage comes in Phase 2.
          </p>
        </section>

        {/* 2 — Title & caption */}
        <section className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">2. Title & caption</h2>
          <label className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="title">
            Title
          </label>
          <input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What Happens If You Fall Into a Black Hole"
            className={inputClass}
          />

          {/* Beam suggestions: one click, titles + hashtags appear */}
          <div className="mt-3">
            <button
              type="button"
              onClick={() => runSuggest(0)}
              disabled={suggesting}
              className="w-full rounded-xl bg-gradient-to-r from-red-600 to-rose-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-red-600/20 transition hover:brightness-110 disabled:cursor-wait disabled:opacity-80 sm:w-auto"
            >
              {suggesting ? (
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                  Beam is watching your video…
                </span>
              ) : (
                "✨ Suggest title & hashtags"
              )}
            </button>
            {suggesting && (
              <p aria-live="polite" className="mt-2 text-xs text-zinc-500">
                {SUGGEST_STEPS[suggestStep]}
              </p>
            )}
            {suggestNote && !suggesting && (
              <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                {suggestNote}
              </p>
            )}

            {suggestions && !suggesting && (
              <div className="mt-4 space-y-4 rounded-2xl border border-red-500/25 bg-red-500/[0.04] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                    ✨ Beam&apos;s suggestions
                    <span className="ml-2 text-xs font-normal text-zinc-500">
                      topic: {suggestions.topic || "your video"} ·{" "}
                      {suggestions.bucket}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => runSuggest(suggestVariant + 1)}
                    className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-xs font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
                  >
                    ↻ Regenerate
                  </button>
                </div>

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
                    Title options
                  </p>
                  <ul className="space-y-2">
                    {suggestions.titles.map((option) => (
                      <li
                        key={option}
                        className="flex items-center gap-3 rounded-xl border border-zinc-900/10 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.04]"
                      >
                        <span className="min-w-0 flex-1 text-sm text-zinc-900 dark:text-zinc-100">
                          {option}
                        </span>
                        <button
                          type="button"
                          onClick={() => setTitle(option)}
                          className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
                        >
                          {title === option ? "✓ Used" : "Use"}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
                    Hashtags
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.hashtags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-zinc-900/10 bg-zinc-900/[0.04] px-2.5 py-1 text-xs text-zinc-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-200"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={addTagsToCaption}
                      className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                    >
                      Add to caption
                    </button>
                    <button
                      type="button"
                      onClick={copyTags}
                      className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-xs font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
                    >
                      {copiedTags ? "✓ Copied" : "Copy all"}
                    </button>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
                    Caption idea
                  </p>
                  <div className="flex items-center gap-3 rounded-xl border border-zinc-900/10 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
                    <span className="min-w-0 flex-1 text-sm text-zinc-900 dark:text-zinc-100">
                      {suggestions.caption}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCaption(suggestions.caption)}
                      className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
                    >
                      Use
                    </button>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-zinc-500">
                  Smart suggestions from your file name and text. Full AI
                  video watching comes with the AI connection.
                </p>
              </div>
            )}
          </div>
          <label className="mb-1 mt-4 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="caption">
            Caption (used on TikTok, Instagram and Facebook)
          </label>
          <textarea
            id="caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Stretched like spaghetti 😳 #blackhole #space #fyp"
            rows={4}
            className={`${inputClass} resize-none`}
          />
          <p className="mt-1 text-right text-xs text-zinc-500 dark:text-zinc-600">
            {caption.length} characters
          </p>

          {/* First comment: posted right after the video (hashtag groups) */}
          <label className="mb-1 mt-2 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="first-comment">
            First comment (optional)
          </label>
          <textarea
            id="first-comment"
            value={firstComment}
            onChange={(e) => setFirstComment(e.target.value)}
            placeholder="#shorts #fyp — or a pinned question for viewers"
            rows={2}
            className={`${inputClass} resize-none`}
          />
          <p className="mt-1 text-xs text-zinc-500">
            Saved with the post. Auto-posting the first comment activates
            when platform connections go live (Phase 2) — until then it is
            stored here ready to use.
          </p>

          {/* Caption templates: reuse captions + hashtag groups */}
          <div className="mt-5 rounded-2xl border border-zinc-900/10 p-4 dark:border-white/10">
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">
              Caption templates
            </p>
            {templates.length === 0 ? (
              <p className="mt-1 text-xs text-zinc-500">
                No templates yet. Write a caption above, name it, and save
                it here to reuse on future posts.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {templates.map((template) => (
                  <li
                    key={template.id}
                    className="rounded-xl border border-zinc-900/10 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    {renamingId === template.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          aria-label="New template name"
                          className="min-w-0 flex-1 rounded-lg border border-zinc-900/10 bg-transparent px-3 py-1.5 text-sm text-zinc-900 outline-none focus:border-violet-500/60 dark:border-white/10 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => confirmRename(template.id)}
                          className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-500"
                        >
                          Save name
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            {template.name}
                          </span>
                          <span className="block truncate text-xs text-zinc-500">
                            {template.text}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => insertTemplate(template)}
                          className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-500"
                        >
                          Insert
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(template.id);
                            setRenameValue(template.name);
                          }}
                          className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => removeTemplate(template)}
                          className="rounded-lg border border-red-400/30 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-400/10 dark:text-red-400"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Template name, e.g. Shorts hashtags"
                aria-label="Template name"
                className="min-w-0 flex-1 rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] px-3 py-2 text-sm text-zinc-900 outline-none placeholder:text-zinc-500 focus:border-violet-500/60 dark:border-white/10 dark:bg-white/[0.03] dark:text-white"
              />
              <button
                type="button"
                onClick={saveCaptionAsTemplate}
                disabled={!caption.trim()}
                title={caption.trim() ? undefined : "Write a caption first"}
                className="rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
              >
                Save caption as template
              </button>
            </div>
          </div>
        </section>

        {/* 3 — Platforms */}
        <section className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">3. Post to</h2>
          <div className="grid grid-cols-2 gap-3">
            {PLATFORMS.map((platform) => {
              const comingSoon = Boolean(platform.comingSoon);
              const selected = !comingSoon && platforms.includes(platform.id);
              // Plan lock tag, e.g. Instagram/Facebook need Creator.
              const locked = !comingSoon && !planIncludes(planId, platform.id);
              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => togglePlatform(platform.id)}
                  aria-pressed={selected}
                  title={comingSoon ? `${platform.name} is coming soon` : undefined}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition ${
                    comingSoon
                      ? "border-zinc-900/10 dark:border-white/10 bg-transparent text-zinc-400 opacity-70 grayscale hover:opacity-100 dark:text-zinc-500"
                      : selected
                      ? "border-zinc-900/30 dark:border-white/30 bg-zinc-900/[0.07] dark:bg-white/[0.07] text-zinc-900 dark:text-white"
                      : "border-zinc-900/10 dark:border-white/10 bg-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]"
                  }`}
                >
                  <PlatformIcon id={platform.id} size={28} />
                  <span>
                    {platform.name}
                    {comingSoon ? (
                      <span className="block text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        Coming soon
                      </span>
                    ) : locked ? (
                      <span className="block text-[11px] font-normal text-red-600 dark:text-red-400">
                        🔒 {planNeededFor(platform.id).name} plan
                      </span>
                    ) : null}
                  </span>
                  <span className="ml-auto text-xs">{selected ? "✓" : ""}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4 — When */}
        <section className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">4. When</h2>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode("now")}
              aria-pressed={mode === "now"}
              className={`rounded-xl border px-4 py-3 text-sm font-medium transition ${
                mode === "now"
                  ? "border-violet-500/60 bg-violet-600/15 text-zinc-900 dark:text-white"
                  : "border-zinc-900/10 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]"
              }`}
            >
              Post now
            </button>
            <button
              type="button"
              onClick={() => setMode("schedule")}
              aria-pressed={mode === "schedule"}
              className={`rounded-xl border px-4 py-3 text-sm font-medium transition ${
                mode === "schedule"
                  ? "border-violet-500/60 bg-violet-600/15 text-zinc-900 dark:text-white"
                  : "border-zinc-900/10 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]"
              }`}
            >
              Schedule
            </button>
          </div>

          {mode === "schedule" && (
            <div className="mt-4">
              <label className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="when">
                Date and time
              </label>
              <input
                id="when"
                type="datetime-local"
                value={scheduleValue}
                onChange={(e) => setScheduleValue(e.target.value)}
                className={inputClass}
              />
            </div>
          )}

          {/* 🎯 Best time to post — Beam's recommendation */}
          {bestTimes && (
          <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/[0.05] p-4">
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">
              🎯 Best time to post
              <span className="ml-2 text-xs font-normal text-zinc-500">
                {bestTimes.timezoneLabel}
              </span>
              <span
                className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  bestTimes.source === "channel-analytics"
                    ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300"
                    : "border-zinc-400/25 bg-zinc-400/10 text-zinc-600 dark:text-zinc-400"
                }`}
              >
                {bestTimes.source === "channel-analytics"
                  ? "Based on your channel analytics"
                  : "Based on platform peak times"}
              </span>
            </p>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-bold text-zinc-900 dark:text-white">
                  {bestTimes.top.label}
                  <span className="ml-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    {bestTimes.top.score}/100
                  </span>
                </p>
                <ul className="mt-1.5 space-y-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                  {bestTimes.top.reasons.map((reason) => (
                    <li key={reason}>✓ {reason}</li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => applySlot(bestTimes.top)}
                className="shrink-0 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
              >
                {usedSlot === bestTimes.top.at ? "✓ Time set" : "Use this time"}
              </button>
            </div>

            <p className="mb-2 mt-4 text-xs font-medium uppercase tracking-wide text-zinc-500">
              Also strong
            </p>
            <ul className="space-y-2">
              {bestTimes.alternatives.map((slot) => (
                <li
                  key={slot.at}
                  className="flex items-center gap-3 rounded-xl border border-zinc-900/10 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <span className="min-w-0 flex-1 text-sm text-zinc-900 dark:text-zinc-100">
                    {slot.label}
                    <span className="ml-2 text-xs text-zinc-500">
                      {slot.score}/100
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => applySlot(slot)}
                    className="shrink-0 rounded-lg border border-amber-500/50 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/10 dark:text-amber-300"
                  >
                    {usedSlot === slot.at ? "✓ Time set" : "Use"}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
              Based on platform peak times + your Postbeam history.
              Connecting your channels (Phase 2) will let Beam learn
              from your real views and engagement per hour.
            </p>
          </div>
          )}

          {error && (
            <p className="mt-4 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void save(mode === "now" ? "posted" : "scheduled")}
              disabled={publishing !== null}
              className="rounded-xl bg-violet-600 px-6 py-3 text-sm font-medium text-white transition hover:bg-violet-500 disabled:opacity-50"
            >
              {publishing ?? (mode === "now" ? "Post now" : "Schedule post")}
            </button>
            <button
              type="button"
              onClick={() => void save("draft")}
              className="rounded-xl border border-zinc-900/15 dark:border-white/15 px-6 py-3 text-sm font-medium text-zinc-800 dark:text-zinc-200 transition hover:bg-zinc-900/5 dark:hover:bg-white/5"
            >
              Save as draft
            </button>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            “Post now” really uploads to connected YouTube + TikTok
            (TikTok stays private until its audit approves; YouTube may
            stay private until Google verification). Facebook/Instagram
            publishing opens after Meta App Review. Scheduled posts are
            saved here until cloud storage + scheduler land.
          </p>
        </section>
      </div>
    </div>
  );
}
