"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { useToasts } from "@/components/Toasts";
import PlatformIcon from "@/components/PlatformIcon";
import { addPost, formatBytes, newPostId } from "@/lib/store";
import { isHashLikeName, suggestTitlesAndTags, type Suggestions } from "@/lib/suggest";
import { recommendBestTimes, type BestTimeSlot } from "@/lib/bestTime";
import { getBestTimeInsights } from "@/lib/analytics";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";
import { PLATFORMS, type PlatformId, type PostStatus } from "@/lib/types";
import { planIncludes, planNeededFor } from "@/lib/plan";
import { usePlan } from "@/lib/usePlan";
import { useUpgradePrompt } from "@/components/UpgradeModal";
import LockedFeature from "@/components/LockedFeature";
import { planHasFeature, planHasPlatform, PLAN_LIMITS } from "@/lib/features";
import { publishToFacebook, publishToInstagram, publishToLinkedIn, publishToTikTok, publishToYouTube } from "@/lib/publish";
import UnconnectedPlatformModal from "@/components/UnconnectedPlatformModal";
import ThumbnailPicker from "@/components/ThumbnailPicker";
import TikTokPostOptionsPanel, { EMPTY_TIKTOK_OPTIONS } from "@/components/TikTokPostOptions";
import { validateTikTokOptions, type TikTokPostOptions } from "@/lib/tiktokOptions";
import YouTubePostOptionsPanel from "@/components/YouTubePostOptions";
import { DEFAULT_YOUTUBE_OPTIONS, validateYouTubeOptions, type YouTubePostOptions } from "@/lib/youtubeOptions";
import {
  fetchPlatformIssues,
  platformIssuesSelected,
  type PlatformIssue,
} from "@/lib/platformConnections";
import { useFacebookDestination } from "@/lib/useFacebookPage";
import FacebookManualShare from "@/components/FacebookManualShare";
import { manualPendingResult } from "@/lib/facebookDestination";
import type { PublishResult, ScheduledPost } from "@/lib/types";
import { useLinkedInConfigured } from "@/lib/useLinkedInConfigured";
import { platformInfo } from "@/lib/types";
import { createManualSharePackage, schedulePostOnServer } from "@/lib/schedule";
import {
  isVideoFile,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
  useVideoDrop,
  VIDEO_ACCEPT,
} from "@/lib/useVideoDrop";

const SUGGEST_STEPS = [
  "Reading your title…",
  "Finding the hook…",
  "Writing titles…",
];

function defaultScheduleValue(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(12, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toScheduleValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function markSuggestionsTried() {
  try {
    window.localStorage.setItem("postbeam-tried-suggestions", "1");
  } catch {
  }
}

export default function CreatePostPage() {
  const router = useRouter();
  const { toast } = useToasts();
  const posts = usePosts();
  const profile = useProfile();
  const planId = usePlan();
  const { promptIfLocked } = useUpgradePrompt();

  const [facebookPreferProfile, setFacebookPreferProfile] = useState(false);
  const facebookDest = useFacebookDestination(facebookPreferProfile);
  const facebookPageLabel = facebookDest && !["not-connected", "reconnect", "unknown"].includes(facebookDest.mode) ? facebookDest.label : null;
  const [manualPackage, setManualPackage] = useState<ScheduledPost | null>(null);
  const linkedinConfigured = useLinkedInConfigured();
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [thumbnail, setThumbnail] = useState<File | null>(null);
  const [tiktokOptions, setTiktokOptions] = useState<TikTokPostOptions>(EMPTY_TIKTOK_OPTIONS);
  const [youtubeOptions, setYoutubeOptions] = useState<YouTubePostOptions>(DEFAULT_YOUTUBE_OPTIONS);

  const [platforms, setPlatforms] = useState<PlatformId[]>([
    "youtube",
    "tiktok",
    "instagram",
  ]);
  const [mode, setMode] = useState<"now" | "schedule">("schedule");
  const [scheduleValue, setScheduleValue] = useState("");
  useEffect(() => {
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
  const [unconnectedPrompt, setUnconnectedPrompt] = useState<PlatformIssue[] | null>(null);

  function uncheckPlatform(id: PlatformId) {
    setPlatforms((current) => current.filter((p) => p !== id));
    setUnconnectedPrompt((current) => {
      const remaining = (current ?? []).filter((issue) => issue.id !== id);
      return remaining.length > 0 ? remaining : null;
    });
    toast(`${platformInfo(id).name} unchecked`, "info");
  }

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [suggesting, setSuggesting] = useState(false);
  const [suggestStep, setSuggestStep] = useState(0);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [suggestVariant, setSuggestVariant] = useState(0);
  const [suggestNote, setSuggestNote] = useState<string | null>(null);
  const [copiedTags, setCopiedTags] = useState(false);
  const suggestTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const timers = suggestTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);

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
    if (!title.trim() && !isHashLikeName(file.name)) {
      setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    }
  }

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
    if (id === "linkedin" && !linkedinConfigured && !platforms.includes(id)) {
      toast("LinkedIn is coming soon — it opens once the LinkedIn developer app keys are added.", "info");
      return;
    }
    if (promptIfLocked(id, platforms.includes(id))) return;
    setPlatforms((current) =>
      current.includes(id)
        ? current.filter((p) => p !== id)
        : [...current, id],
    );
  }

  function runSuggest(variant: number) {
    if (!title.trim() && !caption.trim() && (!videoFile || isHashLikeName(videoFile.name))) {
      setSuggestNote("Type a few words as the title first — Beam suggests from your title and caption.");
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
    const lockedSelected = platforms.find((id) => !planHasPlatform(planId, id));
    if (lockedSelected) {
      promptIfLocked(lockedSelected, false);
      setError("That platform is not on your plan — upgrade or untick it.");
      return;
    }
    if (status !== "draft" && platforms.includes("youtube")) {
      const ytProblem = validateYouTubeOptions(youtubeOptions);
      if (ytProblem) { setError(ytProblem); return; }
    }
    if (status !== "draft" && platforms.includes("tiktok")) {
      const tiktokProblem = validateTikTokOptions(tiktokOptions);
      if (tiktokProblem) { setError(tiktokProblem); return; }
    }
    if (status !== "draft") {
      setPublishing("Checking connections…");
      const connections = await fetchPlatformIssues();
      setPublishing(null);
      const unconnected = platformIssuesSelected(platforms, connections)
        .filter((i) => !(facebookPreferProfile && i.kind === "facebook-choose-page"));
      if (unconnected.length > 0) {
        setError(null);
        setUnconnectedPrompt(unconnected);
        return;
      }
    }
    if (status === "scheduled") {
      const limit = PLAN_LIMITS[planId].scheduledPerMonth;
      const when = new Date(scheduleValue);
      const used = posts.filter((post) => {
        if (post.status !== "scheduled" || !post.scheduledAt) return false;
        const d = new Date(post.scheduledAt);
        return d.getFullYear() === when.getFullYear() && d.getMonth() === when.getMonth();
      }).length;
      if (used >= limit) {
        setError(`Your plan allows ${limit} scheduled posts that month. Upgrade for more.`);
        return;
      }
    }
    setError(null);
    let publishResults: Record<string, PublishResult> | undefined;
    let publishError: string | undefined;
    if (status === "posted") {
      if (!videoFile) { setError("Pick a video file first — Post now uploads it for real."); return; }
      const results: string[] = []; const failures: string[] = [];
      publishResults = {};
      const record = (id: PlatformId, ok: boolean, detail?: string) => {
        // Publish helpers append " · thumbnail …" notes to their result
        // string; store the note separately so it survives in Calendar
        // instead of vanishing with the toast.
        const [head, ...rest] = (detail ?? "").split(" · ");
        publishResults![id] = ok
          ? {
              ok,
              url: head.startsWith("http") ? head : undefined,
              note: [head.startsWith("http") ? "" : head, ...rest].filter(Boolean).join(" · ") || undefined,
              at: new Date().toISOString(),
            }
          : { ok, error: detail ?? "failed", at: new Date().toISOString() };
      };
      setPublishing("Posting…");
      try {
        if (platforms.includes("youtube")) {
          try { const url = await publishToYouTube(videoFile, title.trim(), caption.trim(), setPublishing, thumbnail, youtubeOptions); results.push(`YouTube ✓ ${url}`); record("youtube", true, url); }
          catch (e) { const msg = e instanceof Error ? e.message : "failed"; failures.push(`YouTube: ${msg}`); record("youtube", false, msg); }
        }
        if (platforms.includes("tiktok")) {
          try { const ttNote = await publishToTikTok(videoFile, caption.trim() ? `${title.trim()} ${caption.trim()}` : title.trim(), setPublishing, tiktokOptions, thumbnail); results.push(`TikTok ✓${ttNote ? ` · ${ttNote}` : ""}`); record("tiktok", true, ttNote); }
          catch (e) { const msg = e instanceof Error ? e.message : "failed"; failures.push(`TikTok: ${msg}`); record("tiktok", false, msg); }
        }
        if (platforms.includes("instagram")) {
          try { const url = await publishToInstagram(videoFile, title.trim(), caption.trim(), setPublishing, thumbnail); results.push(`Instagram ✓ ${url}`); record("instagram", true, url); }
          catch (e) { const msg = e instanceof Error ? e.message : "failed"; failures.push(`Instagram: ${msg}`); record("instagram", false, msg); }
        }
        if (platforms.includes("linkedin")) {
          try { const url = await publishToLinkedIn(videoFile, title.trim(), caption.trim(), setPublishing, thumbnail); results.push(`LinkedIn ✓ ${url}`); record("linkedin", true, url); }
          catch (e) { const msg = e instanceof Error ? e.message : "failed"; failures.push(`LinkedIn: ${msg}`); record("linkedin", false, msg); }
        }
        if (platforms.includes("facebook")) {
          if (facebookDest?.mode === "profile-manual") {
            // Meta cannot auto-post profiles: prepare manual package.
            publishResults!["facebook"] = manualPendingResult();
            results.push("Facebook profile ◐ ready to share manually");
          } else {
            try { const page = await publishToFacebook(videoFile, title.trim(), caption.trim(), setPublishing, thumbnail); results.push(`Facebook ✓ ${page}`); record("facebook", true, page); }
            catch (e) { const msg = e instanceof Error ? e.message : "failed"; failures.push(`Facebook: ${msg}`); record("facebook", false, msg); }
          }
        }
      } finally { setPublishing(null); }
      publishError = failures.length ? failures.join(" ") : undefined;
      if (publishResults?.facebook?.manual === "pending") {
        try {
          const pkg = await createManualSharePackage({
            file: videoFile, title: title.trim(), caption: caption.trim(),
            firstComment: planHasFeature(planId, "firstComment") ? firstComment.trim() || undefined : undefined,
            platforms, publishResults, onProgress: setPublishing,
          });
          setManualPackage(pkg);
          toast(results.join(" · "));
          if (failures.length) setError(failures.join(" "));
          return;
        } catch (e) {
          failures.push(`Facebook manual share: ${e instanceof Error ? e.message : "could not prepare package"}`);
          publishError = failures.join(" ");
        }
      }
      if (results.length === 0) {
        // Nothing posted anywhere: keep an honest Failed record with the
        // per-platform errors, and stay here so the errors can be read.
        addPost({
          id: newPostId(),
          title: title.trim(),
          caption: caption.trim(),
          firstComment: planHasFeature(planId, "firstComment") ? firstComment.trim() || undefined : undefined,
          platforms,
          status: "failed",
          scheduledAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          videoName: videoFile.name,
          videoSize: videoFile.size,
          publishResults,
          publishError,
        });
        setError(failures.join(" ") || "Nothing was posted.");
        return;
      }
      if (failures.length) setError(failures.join(" "));
      toast(results.join(" · "));
    }

    if (status === "scheduled") {
      if (!videoFile) {
        setError("Pick a video file first — scheduled posts upload the video to Postbeam so it can post at your chosen time, even while you are offline.");
        return;
      }
      const when = new Date(scheduleValue);
      if (when.getTime() < Date.now() - 60_000) {
        setError("That time is already past — pick a future time, or use Post now.");
        return;
      }
      setPublishing("Scheduling…");
      try {
        const { note } = await schedulePostOnServer({
          file: videoFile,
          title: title.trim(),
          caption: caption.trim(),
          firstComment: planHasFeature(planId, "firstComment") ? firstComment.trim() || undefined : undefined,
          platforms,
          scheduledAt: when,
          thumbnail,
          tiktokOptions: platforms.includes("tiktok") ? tiktokOptions : null,
          youtubeOptions: platforms.includes("youtube") ? youtubeOptions : null,
          facebookDestination: platforms.includes("facebook")
            ? facebookDest?.mode === "profile-manual" ? "profile" : "page"
            : undefined,
          onProgress: setPublishing,
        });
        toast(note ? `Post scheduled — ${note}` : facebookDest?.mode === "profile-manual" && platforms.includes("facebook")
          ? "Post scheduled — other platforms publish automatically; Facebook profile will be ready to share manually at that time"
          : "Post scheduled — it will publish automatically at your chosen time");
        router.push("/calendar");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not schedule that post.");
      } finally {
        setPublishing(null);
      }
      return;
    }

    addPost({
      id: newPostId(),
      title: title.trim(),
      caption: caption.trim(),
      firstComment: planHasFeature(planId, "firstComment") ? firstComment.trim() || undefined : undefined,
      platforms,
      status,
      scheduledAt:
        status === "draft" ? null : new Date().toISOString(),
      createdAt: new Date().toISOString(),
      videoName: videoFile?.name ?? null,
      videoSize: videoFile?.size ?? null,
      publishResults,
      publishError,
    });

    toast(status === "draft" ? "Draft saved" : "Posted for real — see results above");
    router.push("/dashboard");
  }

  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only clock
    setNow(new Date());
  }, []);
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
              e.target.value = ""; 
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
            Scheduled posts upload the video to Postbeam storage and publish
            automatically at your chosen time.
          </p>
        </section>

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
                  Smart suggestions from your title and caption — free,
                  no AI cost. Edit anything before posting.
                </p>
              </div>
            )}
          </div>
          <label className="mb-1 mt-4 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="caption">
            Caption (used on TikTok, Instagram, Facebook and LinkedIn; YouTube uses it if its description is blank)
          </label>
          <textarea
            id="caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Stretched like spaghetti 😳 #blackhole #space #fyp"
            rows={4}
            className={`${inputClass} resize-none`}
          />
          <p aria-live="polite" className="mt-1 text-right text-xs text-zinc-500 dark:text-zinc-600">
            {caption.length} characters
          </p>

          <ThumbnailPicker
            value={thumbnail}
            onChange={setThumbnail}
            onError={(message) => toast(message, "error")}
          />

          {!planHasFeature(planId, "firstComment") ? (
            <div className="mt-4"><LockedFeature feature="firstComment" /></div>
          ) : (<>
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
            Saved with the post, ready to paste as the first comment.
          </p>
          </>)}

        </section>

        <section className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">3. Post to</h2>
          <div className="grid grid-cols-2 gap-3">
            {PLATFORMS.map((platform) => {
              const comingSoon = Boolean(platform.comingSoon) || (platform.id === "linkedin" && !linkedinConfigured);
              const selected = !comingSoon && platforms.includes(platform.id);
              const locked = !comingSoon && !planIncludes(planId, platform.id);
              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => togglePlatform(platform.id)}
                  aria-pressed={selected}
                  title={comingSoon ? `${platform.name} is coming soon` : undefined}
                  className={`relative flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border py-3 pl-4 pr-9 text-left text-sm font-medium transition ${
                    comingSoon
                      ? "border-zinc-900/10 dark:border-white/10 bg-transparent text-zinc-400 opacity-70 grayscale hover:opacity-100 dark:text-zinc-500"
                      : selected
                      ? "border-zinc-900/30 dark:border-white/30 bg-zinc-900/[0.07] dark:bg-white/[0.07] text-zinc-900 dark:text-white"
                      : "border-zinc-900/10 dark:border-white/10 bg-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]"
                  }`}
                >
                  <span className="shrink-0"><PlatformIcon id={platform.id} size={28} /></span>
                  <span className="min-w-0 truncate">
                    {platform.name}
                    {comingSoon ? (
                      <span className="block text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        Coming soon
                      </span>
                    ) : locked ? (
                      <span className="block text-[11px] font-normal text-red-600 dark:text-red-400">
                        🔒 {planNeededFor(platform.id).name} plan
                      </span>
                    ) : platform.id === "facebook" && facebookPageLabel ? (
                      <span className="block truncate text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                        {facebookPageLabel}
                      </span>
                    ) : null}
                  </span>
                  {selected ? (
                    <span aria-hidden="true" className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold leading-none text-white">✓</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>

        {platforms.includes("youtube") && (
          <YouTubePostOptionsPanel value={youtubeOptions} onChange={setYoutubeOptions} />
        )}

        {platforms.includes("tiktok") && (
          <TikTokPostOptionsPanel value={tiktokOptions} onChange={setTiktokOptions} />
        )}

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
            “Post now” really uploads to your connected YouTube, TikTok,
            Instagram, Facebook Page (automatic) and LinkedIn profile (Pro).
            Facebook profile uses manual share — Meta does not allow apps
            to auto-post personal profiles. Scheduled posts publish
            automatically at your chosen time; a scheduled Facebook
            profile post becomes ready to share manually then.
          </p>
          {manualPackage && (
            <FacebookManualShare
              post={manualPackage}
              file={videoFile}
              onResolved={() => setManualPackage(null)}
            />
          )}
        </section>
      </div>

      {unconnectedPrompt && (
        <UnconnectedPlatformModal
          issues={unconnectedPrompt}
          onUncheck={uncheckPlatform}
          onClose={() => setUnconnectedPrompt(null)}
          onUseFacebookProfile={() => {
            setFacebookPreferProfile(true);
            setUnconnectedPrompt((cur) => {
              const rest = (cur ?? []).filter((i) => i.kind !== "facebook-choose-page");
              return rest.length ? rest : null;
            });
            toast("Facebook will use your profile (manual share)", "info");
          }}
        />
      )}
    </div>
  );
}
