/**
 * ui.tsx — small reusable building blocks.
 *
 * A "component" is a function that returns a piece of UI.
 * We define each piece once here and reuse it on every page,
 * so the design stays consistent and changes happen in one place.
 */

import Link from "next/link";
import { platformInfo, type PlatformId, type PostStatus, type ScheduledPost } from "@/lib/types";
import PlatformIcon from "@/components/PlatformIcon";
import { formatBytes, formatDateTime } from "@/lib/store";
import { formatMetric, postMetricList, summarizeMetrics } from "@/lib/analytics";

/**
 * Metric row for a posted video: 👁 views ❤ likes 💬 comments
 * ↗ shares 🔁 reposts, summed across its platforms.
 * Sample metrics (example posts only) are labelled "Sample".
 */
export function MetricRow({ post }: { post: ScheduledPost }) {
  const list = postMetricList(post);
  if (post.status !== "posted" || list.length === 0) return null;
  const totals = summarizeMetrics(list);
  const items: [string, string, number][] = [
    ["👁", "views", totals.views],
    ["❤", "likes", totals.likes],
    ["💬", "comments", totals.comments],
    ["↗", "shares", totals.shares],
    ["🔁", "reposts", totals.reposts],
  ];
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
      {items.map(([icon, label, value]) => (
        <span key={label} title={label}>
          {icon} {formatMetric(value)}
        </span>
      ))}
      {post.metricsSample && (
        <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
          Sample
        </span>
      )}
    </div>
  );
}

/** Pill showing one platform with its real logo, e.g. [logo] YouTube */
export function PlatformBadge({ id }: { id: PlatformId }) {
  const info = platformInfo(id);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-900/10 dark:border-white/10 bg-zinc-900/5 dark:bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200">
      <PlatformIcon id={id} size={16} />
      {info.name}
    </span>
  );
}

/** Coloured pill showing a post's status. */
export function StatusBadge({ status }: { status: PostStatus }) {
  const styles: Record<PostStatus, string> = {
    scheduled: "bg-amber-400/10 text-amber-700 dark:text-amber-300 border-amber-400/20",
    posted: "bg-emerald-400/10 text-emerald-700 dark:text-emerald-300 border-emerald-400/20",
    draft: "bg-zinc-400/10 text-zinc-700 dark:text-zinc-300 border-zinc-400/20",
  };
  const labels: Record<PostStatus, string> = {
    scheduled: "Scheduled",
    posted: "Posted",
    draft: "Draft",
  };
  return (
    <span
      className={`inline-flex shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

/** One big number card on the dashboard. */
export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-zinc-900 dark:text-white">{value}</p>
      <p className="mt-1 text-xs text-zinc-500">{hint}</p>
    </div>
  );
}

/** A single post row/card, used on Dashboard and Posts pages. */
export function PostCard({
  post,
  onDelete,
}: {
  post: ScheduledPost;
  onDelete?: (id: string) => void;
}) {
  return (
    <article className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
      {/* Title + badge on one row: the title may wrap, the
          badge never shrinks or breaks onto its own line. */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-medium text-zinc-900 dark:text-white">{post.title}</h3>
          {post.caption && (
            <p className="mt-1 line-clamp-2 break-words text-sm text-zinc-600 dark:text-zinc-400">{post.caption}</p>
          )}
        </div>
        <StatusBadge status={post.status} />
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {post.platforms.map((id) => (
          <PlatformBadge key={id} id={id} />
        ))}
      </div>

      {post.firstComment?.trim() && (
        <p
          className="mt-3 truncate text-xs text-zinc-500"
          title={post.firstComment}
        >
          💬 First comment: {post.firstComment}
        </p>
      )}

      <MetricRow post={post} />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
        <span>
          {post.status === "draft"
            ? `Created ${formatDateTime(post.createdAt)}`
            : `${post.status === "posted" ? "Posted" : "Goes out"} ${formatDateTime(post.scheduledAt)}`}
          {post.videoName && (
            <>
              {" · "}
              {post.videoName}
              {post.videoSize ? ` (${formatBytes(post.videoSize)})` : ""}
            </>
          )}
        </span>
        {onDelete && (
          <button
            type="button"
            onClick={() => onDelete(post.id)}
            className="rounded-lg border border-zinc-900/10 dark:border-white/10 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 transition hover:border-red-400/40 hover:text-red-600 dark:hover:text-red-700 dark:text-red-300"
          >
            Delete
          </button>
        )}
      </div>
    </article>
  );
}

/**
 * Friendly message when a list is empty.
 * Optional: a big icon/emoji, and where the button goes
 * (pass ctaHref={null} to hide the button). Existing calls
 * with just title + body keep working unchanged.
 */
export function EmptyState({
  title,
  body,
  icon = "📭",
  ctaHref = "/create",
  ctaLabel = "+ Create a post",
}: {
  title: string;
  body: string;
  icon?: string;
  ctaHref?: string | null;
  ctaLabel?: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-zinc-900/15 dark:border-white/15 bg-zinc-900/[0.02] dark:bg-white/[0.02] p-8 text-center">
      {icon && (
        <p aria-hidden className="mb-3 text-4xl">
          {icon}
        </p>
      )}
      <p className="font-medium text-zinc-900 dark:text-white">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-600 dark:text-zinc-400">{body}</p>
      {ctaHref && (
        <Link
          href={ctaHref}
          className="mt-4 inline-block rounded-xl bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-500"
        >
          {ctaLabel}
        </Link>
      )}
    </div>
  );
}

/** Page heading used at the top of every page. */
export function PageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <header className="mb-8">
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
        {title}
      </h1>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{subtitle}</p>
    </header>
  );
}
