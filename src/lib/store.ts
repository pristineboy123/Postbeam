/**
 * store.ts — saving and loading posts.
 *
 * For this MVP, posts live in the browser's `localStorage`.
 * localStorage is a small key/value store built into every browser:
 * data saved there survives page refreshes and browser restarts,
 * but it only exists on this one computer/browser.
 *
 * In Phase 2 this file is the ONLY place that needs to change:
 * instead of localStorage, these functions will call a real
 * database/API (e.g. Supabase). Every page uses these helpers,
 * so the pages themselves won't need to change. That is why we
 * keep all storage code in one file.
 */

import type { ScheduledPost } from "./types";

/** The localStorage key. The "v1" lets us change the format later. */
const STORAGE_KEY = "pristine-scheduler-posts-v1";

/** Load all posts. Empty until the user creates real posts. */
export function loadPosts(): ScheduledPost[] {
  // localStorage only exists in the browser, not on the server.
  // Next.js renders pages on the server first, so guard against that.
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScheduledPost[];
    if (!Array.isArray(parsed)) return [];
    // Purge legacy built-in example posts + sample metrics.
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
    // Corrupted data should never crash the app — start fresh.
    return [];
  }
}

/** Save the full list of posts. */
export function savePosts(posts: ScheduledPost[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(posts));
  // Tell any open page "the data changed" so it can re-render.
  window.dispatchEvent(new Event("pristine-posts-changed"));
}

/** Add one new post and return the updated list. */
export function addPost(post: ScheduledPost): ScheduledPost[] {
  const posts = [post, ...loadPosts()];
  savePosts(posts);
  return posts;
}

/** Delete one post by id and return the updated list. */
export function deletePost(id: string): ScheduledPost[] {
  const posts = loadPosts().filter((p) => p.id !== id);
  savePosts(posts);
  return posts;
}

/** Update one post by id (partial fields) and return the updated list. */
export function updatePost(
  id: string,
  changes: Partial<ScheduledPost>,
): ScheduledPost[] {
  const posts = loadPosts().map((p) =>
    p.id === id ? { ...p, ...changes } : p,
  );
  savePosts(posts);
  return posts;
}

/** Make a reasonably unique id without any extra library. */
export function newPostId(): string {
  return `post_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** "12.4 MB" style formatting for file sizes. */
export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "Sun 21 Dec, 12:00" style formatting for dates. */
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
