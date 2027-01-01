"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui";
import PlatformIcon from "@/components/PlatformIcon";
import { useToasts } from "@/components/Toasts";
import { formatBytes, formatDateTime } from "@/lib/store";
import { schedulePostOnServer } from "@/lib/schedule";
import ThumbnailPicker from "@/components/ThumbnailPicker";
import TikTokPostOptionsPanel, { EMPTY_TIKTOK_OPTIONS } from "@/components/TikTokPostOptions";
import { validateTikTokOptions, type TikTokPostOptions } from "@/lib/tiktokOptions";
import YouTubePostOptionsPanel from "@/components/YouTubePostOptions";
import { DEFAULT_YOUTUBE_OPTIONS, validateYouTubeOptions, type YouTubePostOptions } from "@/lib/youtubeOptions";
import { PLATFORMS, platformInfo, type PlatformId } from "@/lib/types";
import UnconnectedPlatformModal from "@/components/UnconnectedPlatformModal";
import {
  fetchPlatformIssues,
  platformIssuesSelected,
  type PlatformIssue,
} from "@/lib/platformConnections";
import { useFacebookDestination } from "@/lib/useFacebookPage";
import { planIncludes, planNeededFor } from "@/lib/plan";
import { usePlan } from "@/lib/usePlan";
import { useUpgradePrompt } from "@/components/UpgradeModal";
import LockedFeature from "@/components/LockedFeature";
import { planHasFeature } from "@/lib/features";
import { isHashLikeName } from "@/lib/suggest";
import {
  BULK_INTERVAL_UNITS,
  bulkIntervalError,
  bulkIntervalLabel,
  bulkIntervalMs,
  type BulkIntervalUnit,
} from "@/lib/bulkInterval";
import {
  isVideoFile,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
  useVideoDrop,
  VIDEO_ACCEPT,
} from "@/lib/useVideoDrop";

interface BulkItem {
  key: string;
  file: File;
  videoName: string;
  videoSize: number;
  title: string;
}


function titleFromFileName(name: string): string {
  if (isHashLikeName(name)) return "";
  return name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
}

function defaultStartValue(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(12, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const inputClass =
  "w-full rounded-xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] px-4 py-3 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 outline-none transition focus:border-violet-500/60";
const sectionClass =
  "rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5";

export default function BulkCreatePage() {
  const router = useRouter();
  const { toast } = useToasts();
  const planId = usePlan();
  const { promptIfLocked } = useUpgradePrompt();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<BulkItem[]>([]);
  const [facebookPreferProfile, setFacebookPreferProfile] = useState(false);
  const facebookDest = useFacebookDestination(facebookPreferProfile);
  const facebookPageLabel = facebookDest && !["not-connected", "reconnect", "unknown"].includes(facebookDest.mode) ? facebookDest.label : null;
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
  const [startValue, setStartValue] = useState("");
  const [intervalValue, setIntervalValue] = useState("1");
  const [intervalUnit, setIntervalUnit] = useState<BulkIntervalUnit>("days");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [unconnectedPrompt, setUnconnectedPrompt] = useState<PlatformIssue[] | null>(null);

  function uncheckPlatform(id: PlatformId) {
    setPlatforms((current) => current.filter((p) => p !== id));
    setUnconnectedPrompt((current) => {
      const remaining = (current ?? []).filter((issue) => issue.id !== id);
      return remaining.length > 0 ? remaining : null;
    });
    toast(`${platformInfo(id).name} unchecked`, "info");
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only clock
    setStartValue(defaultStartValue());
  }, []);

  function handleFiles(files: FileList | File[] | null) {
    if (!files || files.length === 0) return;
    const all = Array.from(files);
    const oversized = all.filter(
      (file) => file.size > MAX_VIDEO_UPLOAD_BYTES,
    );
    if (oversized.length > 0) {
      toast(
        oversized.length === 1
          ? `1 video was skipped — it is over the ${MAX_VIDEO_UPLOAD_LABEL} upload limit.`
          : `${oversized.length} videos were skipped — they are over the ${MAX_VIDEO_UPLOAD_LABEL} upload limit.`,
        "error",
      );
    }
    const videos = all.filter(
      (file) => isVideoFile(file) && file.size <= MAX_VIDEO_UPLOAD_BYTES,
    );
    const skipped = all.length - videos.length - oversized.length;
    if (skipped > 0) {
      toast(
        skipped === 1
          ? "1 file was skipped — it is not a video."
          : `${skipped} files were skipped — they are not videos.`,
        "error",
      );
    }
    if (videos.length === 0) return;
    const added: BulkItem[] = videos.map((file, i) => ({
      key: `${Date.now()}_${i}_${file.name}`,
      file,
      videoName: file.name,
      videoSize: file.size,
      title: titleFromFileName(file.name),
    }));
    setItems((current) => [...current, ...added]);
    setError(null);
    toast(
      added.length === 1 ? "1 video added" : `${added.length} videos added`,
    );
  }

  const { isDragging, dropHandlers } = useVideoDrop({
    onFiles: handleFiles,
    onInvalid: (count) =>
      toast(
        count === 1
          ? "That file is not a video — drop MP4 or MOV files."
          : `${count} files are not videos — drop MP4 or MOV files.`,
        "error",
      ),
  });

  function togglePlatform(id: PlatformId) {
    if (id === "snapchat" && !platforms.includes(id)) {
      toast("Snapchat is coming soon — included in Pro at launch.", "info");
      return;
    }
    if (promptIfLocked(id, platforms.includes(id))) return;
    setPlatforms((current) =>
      current.includes(id)
        ? current.filter((p) => p !== id)
        : [...current, id],
    );
  }

  const intervalNumber = Number(intervalValue);
  const intervalMs = bulkIntervalMs(intervalNumber, intervalUnit);
  const intervalProblem = bulkIntervalError(intervalNumber, intervalUnit);
  const startDate = startValue ? new Date(startValue) : null;
  const startValid = Boolean(startDate && !Number.isNaN(startDate.getTime()));
  const timeFor = (index: number): Date | null =>
    startValid && intervalMs !== null && startDate
      ? new Date(startDate.getTime() + index * intervalMs)
      : null;

  async function createAll() {
    if (items.length === 0) {
      setError("Add at least one video first.");
      return;
    }
    if (items.some((item) => !item.title.trim())) {
      setError("Every video needs a title — one is empty.");
      return;
    }
    if (platforms.length === 0) {
      setError("Pick at least one platform.");
      return;
    }
    if (!startValid || !startDate) {
      setError("Pick a start date and time.");
      return;
    }
    if (startDate.getTime() < new Date().getTime()) {
      setError("The start time is in the past — pick a future time.");
      return;
    }
    if (intervalMs === null) {
      setError(intervalProblem ?? "Pick a valid interval.");
      return;
    }

    if (platforms.includes("youtube")) {
      const ytProblem = validateYouTubeOptions(youtubeOptions);
      if (ytProblem) { setError(ytProblem); return; }
    }
    if (platforms.includes("tiktok")) {
      const tiktokProblem = validateTikTokOptions(tiktokOptions);
      if (tiktokProblem) { setError(tiktokProblem); return; }
    }
    setBusy("Checking connections…");
    const connections = await fetchPlatformIssues();
    const unconnected = platformIssuesSelected(platforms, connections)
      .filter((i) => !(facebookPreferProfile && i.kind === "facebook-choose-page"));
    if (unconnected.length > 0) {
      setBusy(null);
      setError(null);
      setUnconnectedPrompt(unconnected);
      return;
    }

    setBusy("Scheduling…");
    let done = 0;
    try {
      for (const [index, item] of items.entries()) {
        const at = timeFor(index) as Date;
        await schedulePostOnServer({
          file: item.file,
          title: item.title.trim(),
          caption: caption.trim(),
          firstComment: firstComment.trim() || undefined,
          platforms,
          scheduledAt: at,
          thumbnail,
          tiktokOptions: platforms.includes("tiktok") ? tiktokOptions : null,
          youtubeOptions: platforms.includes("youtube") ? youtubeOptions : null,
          source: "bulk",
          facebookDestination: platforms.includes("facebook")
            ? facebookDest?.mode === "profile-manual" ? "profile" : "page"
            : undefined,
          onProgress: (msg) => setBusy(`${index + 1}/${items.length}: ${msg}`),
        });
        done += 1;
      }
      toast(done === 1 ? "1 post scheduled" : `${done} posts scheduled`);
      router.push("/calendar");
    } catch (e) {
      setError(
        `${done > 0 ? `${done} scheduled. ` : ""}${e instanceof Error ? e.message : "Could not schedule the rest."}`,
      );
    } finally {
      setBusy(null);
    }
  }

  if (!planHasFeature(planId, "bulkUpload")) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Bulk upload" subtitle="Add several videos at once and stagger them across your calendar." />
        <LockedFeature feature="bulkUpload" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Bulk upload"
          subtitle="Add several videos at once and stagger them across your calendar."
        />
        <Link
          href="/create"
          className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
        >
          ← Single post
        </Link>
      </div>

      <div className="space-y-6">
        <section
          {...dropHandlers}
          className={`${sectionClass} transition ${
            isDragging ? "border-violet-500/70 ring-4 ring-violet-500/15" : ""
          }`}
        >
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">
            1. Videos
          </h2>
          <input
            ref={fileInputRef}
            type="file"
            accept={VIDEO_ACCEPT}
            multiple
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = ""; 
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload videos — drag and drop, or click to browse"
            className={`flex w-full flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition ${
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
              {isDragging
                ? "Drop your videos here"
                : items.length === 0
                  ? "Drag & drop your videos here"
                  : "Add more videos"}
            </span>
            <span className="mt-1 text-sm text-zinc-500">
              {isDragging
                ? "Let go to add them all to the batch"
                : `or click to browse — select several MP4 / MOV files at once, up to ${MAX_VIDEO_UPLOAD_LABEL} each`}
            </span>
          </button>

          {items.length === 0 ? (
            <p className="mt-4 text-center text-sm text-zinc-500">
              No videos yet — add some above and each one gets a title and
              a scheduled time below.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {items.map((item, index) => {
                const at = timeFor(index);
                return (
                  <li
                    key={item.key}
                    className="rounded-xl border border-zinc-900/10 bg-white/60 p-3 dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-600/15 text-xs font-semibold text-violet-700 dark:text-violet-300">
                        {index + 1}
                      </span>
                      <input
                        value={item.title}
                        onChange={(e) =>
                          setItems((current) =>
                            current.map((it) =>
                              it.key === item.key
                                ? { ...it, title: e.target.value }
                                : it,
                            ),
                          )
                        }
                        aria-label={`Title for ${item.videoName}`}
                        placeholder="Post title"
                        className="min-w-0 flex-1 rounded-lg border border-zinc-900/10 bg-transparent px-3 py-2 text-sm text-zinc-900 outline-none focus:border-violet-500/60 dark:border-white/10 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setItems((current) =>
                            current.filter((it) => it.key !== item.key),
                          )
                        }
                        aria-label={`Remove ${item.videoName}`}
                        className="shrink-0 rounded-lg border border-red-400/30 px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-400/10 dark:text-red-400"
                      >
                        Remove
                      </button>
                    </div>
                    <p className="mt-2 pl-10 text-xs text-zinc-500">
                      {item.videoName} · {formatBytes(item.videoSize)}
                      {at
                        ? ` · goes out ${formatDateTime(at.toISOString())}`
                        : " · set a valid start + interval to preview its time"}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-zinc-500">
            Videos upload to Postbeam storage when you create the batch,
            so each post publishes automatically at its time.
          </p>
        </section>

        <section className={sectionClass}>
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">
            2. Shared caption
          </h2>
          <label className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="bulk-caption">
            Caption (used on every post in this batch)
          </label>
          <textarea
            id="bulk-caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="New video every day 😳 #shorts #fyp"
            rows={3}
            className={`${inputClass} resize-none`}
          />
          <ThumbnailPicker
            value={thumbnail}
            onChange={setThumbnail}
            onError={(message) => toast(message, "error")}
            label="Thumbnail (optional, shared by every post in this batch)"
          />
          <label className="mb-1 mt-4 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="bulk-first-comment">
            First comment (optional, shared)
          </label>
          <textarea
            id="bulk-first-comment"
            value={firstComment}
            onChange={(e) => setFirstComment(e.target.value)}
            placeholder="#shorts #fyp"
            rows={2}
            className={`${inputClass} resize-none`}
          />
          <p className="mt-1 text-xs text-zinc-500">
            Saved with each post, ready to paste as the first comment.
          </p>
        </section>

        <section className={sectionClass}>
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">
            3. Post to
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {PLATFORMS.map((platform) => {
              const comingSoon = Boolean(platform.comingSoon) || (platform.id === "snapchat");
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
                      ? "border-zinc-900/10 bg-transparent text-zinc-400 opacity-70 grayscale hover:opacity-100 dark:border-white/10 dark:text-zinc-500"
                      : selected
                        ? "border-zinc-900/30 bg-zinc-900/[0.07] text-zinc-900 dark:border-white/30 dark:bg-white/[0.07] dark:text-white"
                        : "border-zinc-900/10 bg-transparent text-zinc-600 hover:bg-zinc-900/[0.03] dark:border-white/10 dark:text-zinc-400 dark:hover:bg-white/[0.03]"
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
          <YouTubePostOptionsPanel value={youtubeOptions} onChange={setYoutubeOptions} idPrefix="bulk-youtube" />
        )}

        {platforms.includes("tiktok") && (
          <TikTokPostOptionsPanel value={tiktokOptions} onChange={setTiktokOptions} />
        )}

        <section className={sectionClass}>
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">
            4. Stagger schedule
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="bulk-start">
                First post goes out
              </label>
              <input
                id="bulk-start"
                type="datetime-local"
                value={startValue}
                onChange={(e) => setStartValue(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400" htmlFor="bulk-interval">
                Then one post every
              </label>
              <div className="flex gap-2">
                <input
                  id="bulk-interval"
                  type="number"
                  min="1"
                  step="1"
                  value={intervalValue}
                  onChange={(e) => setIntervalValue(e.target.value)}
                  className={inputClass}
                />
                <select
                  value={intervalUnit}
                  onChange={(e) => setIntervalUnit(e.target.value as BulkIntervalUnit)}
                  aria-label="Interval unit"
                  className="rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] px-3 py-3 text-sm text-zinc-900 outline-none focus:border-violet-500/60 dark:border-white/10 dark:bg-white/[0.03] dark:text-white"
                >
                  {BULK_INTERVAL_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {(
                  [
                    [30, "minutes"],
                    [2, "hours"],
                    [6, "hours"],
                    [1, "days"],
                    [1, "weeks"],
                  ] as [number, BulkIntervalUnit][]
                ).map(([value, unit]) => (
                  <button
                    key={`${value}-${unit}`}
                    type="button"
                    onClick={() => {
                      setIntervalValue(String(value));
                      setIntervalUnit(unit);
                    }}
                    className="rounded-full border border-zinc-900/15 px-3 py-1 text-xs font-medium text-zinc-700 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
                  >
                    {bulkIntervalLabel(value, unit)}
                  </button>
                ))}
              </div>
              {intervalProblem && intervalValue !== "" ? (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                  {intervalProblem}
                </p>
              ) : null}
            </div>
          </div>

          {items.length > 0 && (
            <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
              {startValid && intervalMs !== null ? (
                <>
                  Preview: {items.length}{" "}
                  {items.length === 1 ? "post" : "posts"}, one every{" "}
                  {bulkIntervalLabel(intervalNumber, intervalUnit)}, first{" "}
                  {formatDateTime((timeFor(0) as Date).toISOString())}, last{" "}
                  {formatDateTime(
                    (timeFor(items.length - 1) as Date).toISOString(),
                  )}
                  . Each video above shows its own time.
                </>
              ) : (
                "Set a valid start time and interval to preview the schedule."
              )}
            </p>
          )}

          {error && (
            <p className="mt-4 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="mt-5">
            <button
              type="button"
              onClick={() => void createAll()}
              disabled={busy !== null}
              className="rounded-xl bg-violet-600 px-6 py-3 text-sm font-medium text-white transition hover:bg-violet-500"
            >
              {busy ?? (items.length > 0
                ? `Create all ${items.length} scheduled ${items.length === 1 ? "post" : "posts"}`
                : "Create all")}
            </button>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Each video uploads to Postbeam storage and publishes
            automatically to your connected YouTube, TikTok, Instagram,
            Facebook Page at its scheduled
            time. Facebook profile posts become ready to share manually
            at their time — Meta does not allow apps to auto-post
            personal profiles.
          </p>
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
