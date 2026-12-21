"use client";

/**
 * calendar/page.tsx — month view of scheduled posts, at "/calendar".
 *
 * How a month grid works:
 *   1. Find the first day of the month and which weekday it falls on.
 *   2. Build a list of cells: some blank cells first (to line up
 *      the weekdays), then one cell per day of the month.
 *   3. For each day, show any posts whose scheduledAt is that day.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import PlatformIcon from "@/components/PlatformIcon";
import { usePosts } from "@/lib/usePosts";
import { useProfile } from "@/lib/useProfile";
import { deletePost, savePosts, updatePost } from "@/lib/store";
import { PLATFORMS, type PlatformId, type ScheduledPost } from "@/lib/types";
import { planIncludes, planNeededFor } from "@/lib/plan";
import { usePlan } from "@/lib/usePlan";
import { PlatformBadge, StatusBadge } from "@/components/ui";
import { useToasts } from "@/components/Toasts";
import { useUpgradePrompt } from "@/components/UpgradeModal";
import { recommendBestTimes } from "@/lib/bestTime";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function CalendarPage() {
  const posts = usePosts();
  const profile = useProfile();
  const { toast } = useToasts();
  const planId = usePlan();
  const { promptIfLocked } = useUpgradePrompt();
  // Day-detail panel: which day is selected (null = panel closed),
  // plus the inline-edit form state for one post at a time.
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCaption, setEditCaption] = useState("");
  const [editTime, setEditTime] = useState("12:00");
  const [editPlatforms, setEditPlatforms] = useState<PlatformId[]>([]);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Esc closes the day panel (or cancels an open edit first).
  useEffect(() => {
    if (selectedDay === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editingId) setEditingId(null);
      else if (confirmDeleteId) setConfirmDeleteId(null);
      else setSelectedDay(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedDay, editingId, confirmDeleteId]);
  // Drag-and-drop: which scheduled post is being dragged, and
  // which day cell is currently highlighted as the drop target.
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropDay, setDropDay] = useState<number | null>(null);

  // 🎯 Beam's recommended posting days (next 7 days) get a star.
  // "Now" only exists in the browser (Next.js pre-render rule).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only clock
    setNow(new Date());
  }, []);
  const bestTimes = useMemo(
    () =>
      now
        ? recommendBestTimes({
            platforms: profile.defaultPlatforms,
            posts,
            timezone: profile.timezone,
            now,
          })
        : null,
    [profile.defaultPlatforms, profile.timezone, posts, now],
  );
  const recommendedDays = new Set(
    bestTimes
      ? [bestTimes.top, ...bestTimes.alternatives].map((slot) => {
          const d = new Date(slot.at);
          return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        })
      : [],
  );

  // Which month are we looking at? Start with the current month.
  // We set it in useEffect (browser-only) because "today" is
  // different on the server and in the browser — Next.js asks us
  // not to read the current time while pre-rendering the page.
  const [cursor, setCursor] = useState<Date | null>(null);
  useEffect(() => {
    const now = new Date();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- "today" only exists in the browser
    setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
  }, []);
  if (!cursor) {
    return (
      <div>
        <PageHeader title="Calendar" subtitle="Your scheduled and posted videos, by day." />
        <p className="text-sm text-zinc-500">Loading calendar…</p>
      </div>
    );
  }

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay(); // 0 = Sunday
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Only scheduled/posted posts have a date to show.
  const datedPosts = posts.filter((p) => p.scheduledAt !== null);

  function postsOnDay(day: number) {
    return datedPosts.filter((post) => {
      const d = new Date(post.scheduledAt as string);
      return (
        d.getFullYear() === year && d.getMonth() === month && d.getDate() === day
      );
    });
  }

  function moveMonth(delta: number) {
    setSelectedDay(null);
    setCursor(new Date(year, month + delta, 1));
  }

  // Scheduled posts in the month on screen (for the empty state).
  const scheduledInMonth = datedPosts.filter((post) => {
    if (post.status !== "scheduled") return false;
    const d = new Date(post.scheduledAt as string);
    return d.getFullYear() === year && d.getMonth() === month;
  });

  /** Drop a dragged scheduled post on a day: same time, new date. */
  function handleDrop(day: number) {
    const post = posts.find((p) => p.id === dragId);
    setDragId(null);
    setDropDay(null);
    if (!post || post.status !== "scheduled" || !post.scheduledAt) return;
    const old = new Date(post.scheduledAt);
    if (
      old.getFullYear() === year &&
      old.getMonth() === month &&
      old.getDate() === day
    ) {
      return; // Dropped back on its own day — nothing to change.
    }
    const moved = new Date(
      year,
      month,
      day,
      old.getHours(),
      old.getMinutes(),
      old.getSeconds(),
    );
    savePosts(
      posts.map((p) =>
        p.id === post.id ? { ...p, scheduledAt: moved.toISOString() } : p,
      ),
    );
    toast(
      `Moved to ${moved.toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
      })} at ${moved.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })}`,
    );
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  const selectedDate =
    selectedDay === null ? null : new Date(year, month, selectedDay);
  const selectedPosts =
    selectedDay === null
      ? []
      : [...postsOnDay(selectedDay)].sort(
          (a, b) =>
            new Date(a.scheduledAt as string).getTime() -
            new Date(b.scheduledAt as string).getTime(),
        );

  function openDay(day: number) {
    setSelectedDay(day);
    setEditingId(null);
    setConfirmDeleteId(null);
    setEditError(null);
  }

  function startEdit(post: ScheduledPost) {
    const d = new Date(post.scheduledAt as string);
    setEditingId(post.id);
    setConfirmDeleteId(null);
    setEditError(null);
    setEditTitle(post.title);
    setEditCaption(post.caption);
    setEditTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
    setEditPlatforms(post.platforms);
  }

  function toggleEditPlatform(id: PlatformId) {
    // Removing always works (even above-plan example posts);
    // re-adding a platform the plan lacks pops the upgrade modal.
    if (promptIfLocked(id, editPlatforms.includes(id))) return;
    setEditPlatforms((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
    );
  }

  function saveEdit(post: ScheduledPost) {
    if (!editTitle.trim()) return setEditError("Give the post a title.");
    if (editPlatforms.length === 0)
      return setEditError("Pick at least one platform.");
    const [hh, mm] = editTime.split(":").map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm))
      return setEditError("Pick a valid time.");
    const when = new Date(year, month, selectedDay as number, hh, mm, 0);
    updatePost(post.id, {
      title: editTitle.trim(),
      caption: editCaption,
      platforms: editPlatforms,
      scheduledAt: when.toISOString(),
    });
    setEditingId(null);
    toast(
      `Saved — ${when.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} at ${when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`,
    );
  }

  function removePost(post: ScheduledPost) {
    deletePost(post.id);
    setConfirmDeleteId(null);
    if (editingId === post.id) setEditingId(null);
    toast(`Deleted "${post.title}"`);
  }

  const today = new Date();
  const isToday = (day: number) =>
    today.getFullYear() === year &&
    today.getMonth() === month &&
    today.getDate() === day;

  // Cells: `null` = blank padding cell, number = a day of the month.
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Calendar"
          subtitle="Your scheduled and posted videos, by day."
        />
        <Link
          href="/create"
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500"
        >
          + Create post
        </Link>
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
          {cursor.toLocaleString(undefined, { month: "long", year: "numeric" })}
        </h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => moveMonth(-1)}
            className="rounded-lg border border-zinc-900/10 dark:border-white/10 px-3 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-900/5 dark:hover:bg-white/5"
          >
            ← Prev
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
            className="rounded-lg border border-zinc-900/10 dark:border-white/10 px-3 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-900/5 dark:hover:bg-white/5"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => moveMonth(1)}
            className="rounded-lg border border-zinc-900/10 dark:border-white/10 px-3 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-900/5 dark:hover:bg-white/5"
          >
            Next →
          </button>
        </div>
      </div>

      {scheduledInMonth.length === 0 && (
        <div className="mb-4 rounded-2xl border border-dashed border-zinc-900/15 p-6 text-center dark:border-white/15">
          <p className="text-3xl" aria-hidden>
            📅
          </p>
          <p className="mt-2 font-medium text-zinc-900 dark:text-white">
            No scheduled posts in{" "}
            {cursor.toLocaleString(undefined, { month: "long" })} yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">
            Schedule a video and it will appear here. Tip: you can drag a
            scheduled post to a different day to move it.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link
              href="/create"
              className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500"
            >
              + Create post
            </Link>
            <Link
              href="/create/bulk"
              className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
            >
              Bulk upload
            </Link>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-zinc-900/10 dark:border-white/10">
        <div className="min-w-[720px]">
          {/* Weekday header row */}
          <div className="grid grid-cols-7 border-b border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03]">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-3 py-2 text-center text-xs font-medium uppercase tracking-wide text-zinc-500"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Day cells */}
          <div className="grid grid-cols-7">
            {cells.map((day, index) => (
              <div
                key={index}
                onClick={day !== null ? () => openDay(day) : undefined}
                role={day !== null ? "button" : undefined}
                tabIndex={day !== null ? 0 : undefined}
                aria-label={
                  day !== null
                    ? `View posts on ${new Date(year, month, day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}`
                    : undefined
                }
                onKeyDown={
                  day !== null
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openDay(day);
                        }
                      }
                    : undefined
                }
                onDragOver={
                  day !== null && dragId
                    ? (e) => {
                        e.preventDefault(); // allow dropping here
                        e.dataTransfer.dropEffect = "move";
                        setDropDay(day);
                      }
                    : undefined
                }
                onDragLeave={
                  day !== null
                    ? () => setDropDay((d) => (d === day ? null : d))
                    : undefined
                }
                onDrop={
                  day !== null
                    ? (e) => {
                        e.preventDefault();
                        handleDrop(day);
                      }
                    : undefined
                }
                className={`min-h-28 border-b border-r border-zinc-900/[0.06] dark:border-white/[0.06] p-2 transition ${
                  day === null
                    ? "bg-zinc-900/[0.01] dark:bg-white/[0.01]"
                    : "cursor-pointer hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]"
                } ${
                  day !== null && selectedDay === day
                    ? "shadow-[inset_0_0_0_2px_rgba(139,92,246,0.9)]"
                    : ""
                } ${
                  day !== null && dropDay === day && dragId
                    ? "bg-violet-500/10 shadow-[inset_0_0_0_2px_rgba(139,92,246,0.6)]"
                    : ""
                }`}
              >
                {day !== null && (
                  <>
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                        isToday(day)
                          ? "bg-violet-600 font-semibold text-white"
                          : "text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      {day}
                    </span>
                    {bestTimes && recommendedDays.has(`${year}-${month}-${day}`) && (
                      <span
                        title={`🎯 Beam recommends posting this day — best slot ${bestTimes.top.label} ${bestTimes.timezoneLabel}`}
                        className="ml-1 text-xs text-amber-500"
                        aria-label="Recommended posting day"
                      >
                        ★
                      </span>
                    )}
                    <div className="mt-1 space-y-1">
                      {postsOnDay(day).map((post) => (
                        <div
                          key={post.id}
                          draggable={post.status === "scheduled"}
                          onDragStart={
                            post.status === "scheduled"
                              ? (e) => {
                                  setDragId(post.id);
                                  e.dataTransfer.setData("text/plain", post.id);
                                  e.dataTransfer.effectAllowed = "move";
                                }
                              : undefined
                          }
                          onDragEnd={() => {
                            setDragId(null);
                            setDropDay(null);
                          }}
                          title={
                            post.status === "scheduled"
                              ? `${post.title} — drag to another day to reschedule`
                              : post.title
                          }
                          className={`truncate rounded-md px-2 py-1 text-[11px] leading-tight ${
                            post.status === "posted"
                              ? "bg-emerald-400/10 text-emerald-800 dark:text-emerald-200"
                              : "cursor-grab bg-amber-400/10 text-amber-800 active:cursor-grabbing dark:text-amber-200"
                          } ${dragId === post.id ? "opacity-50" : ""}`}
                        >
                          <span className="mr-1 inline-flex gap-0.5 align-middle">
                            {post.platforms.map((id) => (
                              <PlatformIcon key={id} id={id} size={12} />
                            ))}
                          </span>
                          {new Date(post.scheduledAt as string).toLocaleTimeString(
                            undefined,
                            { hour: "numeric", minute: "2-digit" },
                          )}{" "}
                          {post.title}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="mt-4 text-xs text-zinc-500">
        Amber = scheduled, green = posted. The small logos are the platforms
        each post goes to. <span className="text-amber-500">★</span> = a day
        Beam recommends posting
        {bestTimes
          ? ` (best slot: ${bestTimes.top.label}, ${bestTimes.timezoneLabel} — see Create post for why)`
          : ""}
        . Click any day to see its posts — edit, delete or add more for
        that day. Drag a scheduled (amber) post to another day to move it —
        the time stays the same.
      </p>
      {/* Day-detail panel: click a day, manage that day's posts.
          Slide-over on desktop, full-height sheet on mobile. */}
      {selectedDay !== null && selectedDate && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          onClick={() => setSelectedDay(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Posts on ${selectedDate.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`}
        >
          <div
            className="flex h-full w-full flex-col overflow-y-auto bg-white shadow-2xl dark:bg-zinc-950 sm:max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-zinc-900/10 bg-white p-5 dark:border-white/10 dark:bg-zinc-950">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                  {selectedDate.toLocaleDateString(undefined, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                </h2>
                <p className="text-sm text-zinc-500">
                  {selectedPosts.length === 0
                    ? "No posts this day yet"
                    : `${selectedPosts.length} post${selectedPosts.length === 1 ? "" : "s"} this day`}
                  {isToday(selectedDay) ? " · Today" : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                aria-label="Close day panel"
                className="rounded-lg border border-zinc-900/10 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-900/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 space-y-3 p-5">
              {selectedPosts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-900/15 p-6 text-center dark:border-white/15">
                  <p className="text-3xl" aria-hidden>📭</p>
                  <p className="mt-2 font-medium text-zinc-900 dark:text-white">
                    Nothing scheduled this day
                  </p>
                  <p className="mx-auto mt-1 max-w-xs text-sm text-zinc-500">
                    Add a video for{" "}
                    {selectedDate.toLocaleDateString(undefined, {
                      weekday: "long",
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    and it will show up here.
                  </p>
                </div>
              ) : (
                selectedPosts.map((post) => {
                  const when = new Date(post.scheduledAt as string);
                  const editing = editingId === post.id;
                  return (
                    <article
                      key={post.id}
                      className="rounded-2xl border border-zinc-900/10 p-4 dark:border-white/10"
                    >
                      <div className="flex gap-3">
                        {/* Cover stand-in: platform logos (no thumbnail stored yet) */}
                        <div className="flex h-16 w-14 shrink-0 flex-wrap content-center items-center justify-center gap-1 rounded-xl bg-zinc-900/[0.04] p-1.5 dark:bg-white/[0.06]">
                          {post.platforms.map((id) => (
                            <PlatformIcon key={id} id={id} size={18} />
                          ))}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="break-words text-sm font-semibold text-zinc-900 dark:text-white">
                            {post.title}
                          </h3>
                          <p className="mt-0.5 text-xs text-zinc-500">
                            {when.toLocaleTimeString(undefined, {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                            {post.videoName ? ` · ${post.videoName}` : ""}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={post.status} />
                            {post.platforms.map((id) => (
                              <PlatformBadge key={id} id={id} />
                            ))}
                          </div>
                        </div>
                      </div>
                      {post.caption && !editing && (
                        <p className="mt-2 line-clamp-2 text-xs text-zinc-500">
                          {post.caption}
                        </p>
                      )}

                      {editing ? (
                        <div className="mt-3 space-y-3 border-t border-zinc-900/10 pt-3 dark:border-white/10">
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Title
                            <input
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-violet-500/60 dark:border-white/10 dark:bg-white/[0.03] dark:text-white"
                            />
                          </label>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Caption
                            <textarea
                              value={editCaption}
                              onChange={(e) => setEditCaption(e.target.value)}
                              rows={3}
                              className="mt-1 w-full rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-violet-500/60 dark:border-white/10 dark:bg-white/[0.03] dark:text-white"
                            />
                          </label>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Time this day
                            <input
                              type="time"
                              value={editTime}
                              onChange={(e) => setEditTime(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-zinc-900/10 bg-zinc-900/[0.03] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-violet-500/60 dark:border-white/10 dark:bg-white/[0.03] dark:text-white"
                            />
                          </label>
                          <div>
                            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                              Platforms
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {PLATFORMS.map((platform) => {
                                const comingSoon = Boolean(platform.comingSoon);
                                const selected =
                                  !comingSoon && editPlatforms.includes(platform.id);
                                const locked =
                                  !comingSoon && !planIncludes(planId, platform.id);
                                return (
                                  <button
                                    key={platform.id}
                                    type="button"
                                    aria-pressed={selected}
                                    title={
                                      comingSoon
                                        ? `${platform.name} is coming soon`
                                        : locked
                                          ? `Needs the ${planNeededFor(platform.id).name} plan`
                                          : platform.name
                                    }
                                    onClick={() => toggleEditPlatform(platform.id)}
                                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition ${
                                      comingSoon
                                        ? "border-zinc-900/10 text-zinc-400 opacity-70 grayscale hover:opacity-100 dark:border-white/10 dark:text-zinc-500"
                                        : selected
                                          ? "border-violet-500/60 bg-violet-500/10 text-zinc-900 dark:text-white"
                                          : "border-zinc-900/10 text-zinc-600 hover:bg-zinc-900/[0.03] dark:border-white/10 dark:text-zinc-400 dark:hover:bg-white/[0.03]"
                                    }`}
                                  >
                                    <PlatformIcon id={platform.id} size={16} />
                                    {platform.name}
                                    {comingSoon ? (
                                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                                        Soon
                                      </span>
                                    ) : locked ? (
                                      <span aria-hidden>🔒</span>
                                    ) : selected ? (
                                      <span aria-hidden>✓</span>
                                    ) : null}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          {editError && (
                            <p className="text-xs font-medium text-red-600 dark:text-red-400">
                              {editError}
                            </p>
                          )}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => saveEdit(post)}
                              className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-500"
                            >
                              Save changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : confirmDeleteId === post.id ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-900/10 pt-3 dark:border-white/10">
                          <p className="w-full text-xs font-medium text-red-600 dark:text-red-400">
                            Delete this post? This cannot be undone.
                          </p>
                          <button
                            type="button"
                            onClick={() => removePost(post)}
                            className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-500"
                          >
                            Yes, delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
                          >
                            Keep it
                          </button>
                        </div>
                      ) : (
                        <div className="mt-3 flex gap-2 border-t border-zinc-900/10 pt-3 dark:border-white/10">
                          <button
                            type="button"
                            onClick={() => startEdit(post)}
                            className="rounded-xl border border-zinc-900/15 px-4 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/5"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(post.id)}
                            className="rounded-xl border border-red-400/30 px-4 py-2 text-sm font-medium text-red-600 transition hover:bg-red-400/10 dark:text-red-400"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            <div className="sticky bottom-0 border-t border-zinc-900/10 bg-white p-5 dark:border-white/10 dark:bg-zinc-950">
              <Link
                href={`/create?date=${year}-${pad(month + 1)}-${pad(selectedDay)}`}
                className="block rounded-xl bg-violet-600 px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-violet-500"
              >
                + Add post to this day
              </Link>
              <p className="mt-2 text-center text-xs text-zinc-500">
                Opens Create post with this date set (12:00 by default).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
