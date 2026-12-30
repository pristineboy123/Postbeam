
import Link from "next/link";
import { platformInfo, type PlatformId, type PostStatus, type ScheduledPost } from "@/lib/types";
import PlatformIcon from "@/components/PlatformIcon";
import FacebookManualShare from "@/components/FacebookManualShare";
import { formatBytes, formatDateTime } from "@/lib/store";
import { formatMetric, postMetricList, summarizeMetrics } from "@/lib/analytics";
import { isPartialResult } from "@/lib/postStatus";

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
    </div>
  );
}

export function PlatformBadge({ id }: { id: PlatformId }) {
  const info = platformInfo(id);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-900/10 dark:border-white/10 bg-zinc-900/5 dark:bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200">
      <PlatformIcon id={id} size={16} />
      {info.name}
    </span>
  );
}

/** Posted on some platforms but failed on others. */
export function isPartiallyPosted(post: ScheduledPost): boolean {
  return isPartialResult(post.publishResults);
}

export function isManualPending(post: ScheduledPost): boolean {
  return post.publishResults?.facebook?.manual === "pending";
}

/** Per-platform ✓/✗ lines with the exact error for each failure. */
export function PublishResultsList({ post }: { post: ScheduledPost }) {
  const results = post.publishResults;
  if (!results || Object.keys(results).length === 0) {
    return post.publishError ? (
      <p className="mt-3 break-words text-xs text-red-600 dark:text-red-300">{post.publishError}</p>
    ) : null;
  }
  const ids = post.platforms.filter((id) => results[id]);
  const extra = Object.keys(results).filter((id) => !ids.includes(id as PlatformId));
  return (
    <ul className="mt-3 space-y-1 text-xs">
      {[...ids, ...extra].map((id) => {
        const r = results[id];
        const name = ["youtube", "tiktok", "instagram", "facebook", "x", "linkedin"].includes(id)
          ? platformInfo(id as PlatformId).name
          : id;
        return (
          <li key={id} className={r.manual === "pending" ? "text-sky-700 dark:text-sky-300" : r.ok ? "text-emerald-700 dark:text-emerald-300" : "break-words text-red-600 dark:text-red-300"}>
            {r.manual === "pending" ? "◐" : r.ok ? "✓" : "✗"} {name}
            {r.manual === "pending" ? " — ready to share manually (not posted yet)" : null}
            {r.manual === "shared" ? " — shared manually to profile" : null}
            {r.manual === "dismissed" ? " — manual share dismissed" : null}
            {r.manual === "expired" ? " — manual share expired" : null}
            {r.ok && r.url?.startsWith("http") ? (
              <> — <a href={r.url.split(" · ")[0]} target="_blank" rel="noreferrer" className="text-violet-600 underline dark:text-violet-300">{r.url.split(" · ")[0]}</a></>
            ) : r.ok && r.url ? ` — ${r.url}` : null}
            {r.ok && (r.note || r.url?.includes(" · ")) ? (
              <span className="text-zinc-600 dark:text-zinc-400"> · {r.note ?? r.url?.split(" · ").slice(1).join(" · ")}</span>
            ) : null}
            {!r.ok && !r.manual && r.error ? ` — ${r.error}` : null}
          </li>
        );
      })}
    </ul>
  );
}

export function StatusBadge({ status, partial = false }: { status: PostStatus; partial?: boolean }) {
  const styles: Record<PostStatus, string> = {
    scheduled: "bg-amber-400/10 text-amber-700 dark:text-amber-300 border-amber-400/20",
    posted: "bg-emerald-400/10 text-emerald-700 dark:text-emerald-300 border-emerald-400/20",
    draft: "bg-zinc-400/10 text-zinc-700 dark:text-zinc-300 border-zinc-400/20",
    publishing: "bg-sky-400/10 text-sky-700 dark:text-sky-300 border-sky-400/20",
    failed: "bg-red-400/10 text-red-700 dark:text-red-300 border-red-400/20",
    manual: "bg-sky-400/10 text-sky-700 dark:text-sky-300 border-sky-400/20",
  };
  const labels: Record<PostStatus, string> = {
    scheduled: "Scheduled",
    posted: "Posted",
    draft: "Draft",
    publishing: "Publishing…",
    failed: "Failed",
    manual: "Ready to share",
  };
  return (
    <span
      className={`inline-flex shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${partial && status !== "manual" ? "bg-amber-400/10 text-amber-700 dark:text-amber-300 border-amber-400/20" : styles[status]}`}
    >
      {partial && status !== "manual" ? "Partially posted" : labels[status]}
    </span>
  );
}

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

export function PostCard({
  post,
  onDelete,
}: {
  post: ScheduledPost;
  onDelete?: (id: string) => void;
}) {
  return (
    <article className="rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
      <div className="flex items-start justify-between gap-3">
        {post.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.coverUrl} alt="" className="h-20 w-14 shrink-0 rounded-xl object-cover" loading="lazy" />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-medium text-zinc-900 dark:text-white">{post.title}</h3>
          {post.caption && (
            <p className="mt-1 line-clamp-2 break-words text-sm text-zinc-600 dark:text-zinc-400">{post.caption}</p>
          )}
        </div>
        <StatusBadge status={post.status} partial={isPartiallyPosted(post)} />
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

      <PublishResultsList post={post} />
      {isManualPending(post) && <FacebookManualShare post={post} />}

      <MetricRow post={post} />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
        <span>
          {post.status === "draft"
            ? `Created ${formatDateTime(post.createdAt)}`
            : `${post.status === "posted" ? "Posted" : post.status === "manual" ? "Ready since" : "Goes out"} ${formatDateTime(post.scheduledAt)}`}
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
