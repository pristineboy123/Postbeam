"use client";

import { useState } from "react";
import Link from "next/link";
import { EmptyState, PageHeader, PostCard } from "@/components/ui";
import { deletePost } from "@/lib/store";
import { usePosts } from "@/lib/usePosts";
import type { PostStatus } from "@/lib/types";
import { usePlan } from "@/lib/usePlan";
import { planHasFeature } from "@/lib/features";

type Filter = "all" | PostStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "scheduled", label: "Scheduled" },
  { id: "posted", label: "Posted" },
  { id: "manual", label: "Ready to share" },
  { id: "draft", label: "Drafts" },
  { id: "failed", label: "Failed" },
];

const EMPTY_STATES: Record<
  Filter,
  { icon: string; title: string; body: string; ctaLabel: string }
> = {
  all: {
    icon: "📭",
    title: "Nothing here yet",
    body: "Posts you create will appear in this list. Try creating your first one.",
    ctaLabel: "+ Create a post",
  },
  scheduled: {
    icon: "📅",
    title: "Nothing scheduled",
    body: "No posts are waiting to go out. Schedule one and it will show up here and on the calendar.",
    ctaLabel: "+ Schedule a post",
  },
  posted: {
    icon: "🚀",
    title: "Nothing posted yet",
    body: "Posts you publish will land here. Create one and beam it everywhere.",
    ctaLabel: "+ Create a post",
  },
  failed: {
    icon: "⚠️",
    title: "Nothing failed",
    body: "Posts that could not publish will appear here with the reason.",
    ctaLabel: "+ Create a post",
  },
  manual: {
    icon: "📘",
    title: "Nothing waiting to share",
    body: "Facebook profile posts Postbeam prepared for manual sharing will appear here until you mark them shared.",
    ctaLabel: "+ Create a post",
  },
  publishing: {
    icon: "🚀",
    title: "Nothing publishing",
    body: "Posts going out right now will appear here.",
    ctaLabel: "+ Create a post",
  },
  draft: {
    icon: "📝",
    title: "No drafts saved",
    body: "Drafts are posts you started but did not schedule yet. Start one now and finish it later.",
    ctaLabel: "+ Start a draft",
  },
};

export default function PostsPage() {
  const posts = usePosts();
  const planId = usePlan();
  const [filter, setFilter] = useState<Filter>("all");

  const visible = posts
    .filter((p) => filter === "all" || p.status === filter)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Posts" subtitle="Everything you have created here." />
        <div className="flex flex-wrap gap-2">
          {planHasFeature(planId, "bulkUpload") && (
          <Link
            href="/create/bulk"
            className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/5"
          >
            ⬆ Bulk upload
          </Link>
          )}
          <Link
            href="/create"
            className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-violet-500"
          >
            + Create post
          </Link>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${
              filter === f.id
                ? "border-violet-500/60 bg-violet-600/15 text-zinc-900 dark:text-white"
                : "border-zinc-900/10 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-900/5 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState {...EMPTY_STATES[filter]} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {visible.map((post) => (
            <PostCard key={post.id} post={post} onDelete={deletePost} />
          ))}
        </div>
      )}
    </div>
  );
}
