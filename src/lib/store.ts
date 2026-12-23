
import type { ScheduledPost } from "./types";

const STORAGE_KEY = "pristine-scheduler-posts-v1";

export function loadPosts(): ScheduledPost[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScheduledPost[];
    if (!Array.isArray(parsed)) return [];
    const real = parsed
      .filter((post) => !post.id.startsWith("seed_"))
      .map((post) => {
        if (!("metricsSample" in post)) return post;
        const { metricsSample: _drop, ...rest } = post as ScheduledPost & { metricsSample?: boolean };
        return rest as ScheduledPost;
      });
    if (real.length !== parsed.length) savePosts(real);
    return real;
  } catch {
    return [];
  }
}

export function savePosts(posts: ScheduledPost[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(posts));
  window.dispatchEvent(new Event("pristine-posts-changed"));
}

export function addPost(post: ScheduledPost): ScheduledPost[] {
  const posts = [post, ...loadPosts()];
  savePosts(posts);
  return posts;
}

export function deletePost(id: string): ScheduledPost[] {
  const posts = loadPosts().filter((p) => p.id !== id);
  savePosts(posts);
  if (id.startsWith("srv_")) {
    void fetch(`/api/posts/${encodeURIComponent(id)}`, { method: "DELETE" })
      .then(() => window.dispatchEvent(new Event("pristine-posts-changed")))
      .catch(() => undefined);
  }
  return posts;
}

export function updatePost(
  id: string,
  changes: Partial<ScheduledPost>,
): ScheduledPost[] {
  const posts = loadPosts().map((p) =>
    p.id === id ? { ...p, ...changes } : p,
  );
  savePosts(posts);
  if (id.startsWith("srv_")) {
    void fetch(`/api/posts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: changes.title,
        caption: changes.caption,
        scheduledAt: changes.scheduledAt ?? undefined,
        platforms: changes.platforms,
      }),
    })
      .then(() => window.dispatchEvent(new Event("pristine-posts-changed")))
      .catch(() => undefined);
  }
  return posts;
}

export function newPostId(): string {
  return `post_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "No date set";
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}
