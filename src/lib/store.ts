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

/**
 * A few example posts so the dashboard/calendar are not empty
 * the first time you open the app. Delete them from the Posts page.
 * Dates are relative to "today" so they always look sensible.
 */
function seedPosts(): ScheduledPost[] {
  const now = new Date();
  const at = (daysFromNow: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + daysFromNow);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  return [
    {
      id: "seed_1",
      title: "What Happens If You Fall Into a Black Hole (example)",
      caption: "Stretched like spaghetti 😳 #blackhole #space #fyp",
      platforms: ["youtube", "tiktok", "instagram"],
      status: "scheduled",
      scheduledAt: at(1, 12),
      createdAt: now.toISOString(),
      videoName: "black-hole-v2-fullhd.mp4",
      videoSize: null,
    },
    {
      id: "seed_2",
      title: "He Found $10 Million. Caught Over $10 of Gas. (example)",
      caption: "He found $10 million… and got caught over $10 of gas 😳",
      platforms: ["youtube", "tiktok", "instagram", "facebook"],
      status: "scheduled",
      scheduledAt: at(3, 12),
      createdAt: now.toISOString(),
      videoName: "ten-million-gas-v2-fullhd.mp4",
      videoSize: null,
    },
    {
      id: "seed_3",
      title: "The Rise and Fall of the Roman Empire (example)",
      caption: "Rome didn't fall in a day. 🏛️ #rome #history",
      platforms: ["youtube", "instagram"],
      status: "posted",
      scheduledAt: at(-2, 12),
      createdAt: at(-3, 10),
      videoName: "roman-empire-v2-fullhd.mp4",
      videoSize: null,
      // SAMPLE metrics on the example post only, clearly flagged.
      // Real numbers arrive via analytics.ts once channels connect.
      metricsSample: true,
      metrics: {
        youtube: {
          views: 1930, likes: 84, comments: 6, shares: 11, reposts: 3,
          updatedAt: now.toISOString(),
        },
        instagram: {
          views: 1450, likes: 67, comments: 4, shares: 8, saves: 19,
          updatedAt: now.toISOString(),
        },
      },
    },
    {
      id: "seed_4",
      title: "New idea — not ready yet (example draft)",
      caption: "",
      platforms: ["tiktok"],
      status: "draft",
      scheduledAt: null,
      createdAt: now.toISOString(),
      videoName: null,
      videoSize: null,
    },
  ];
}

/** Load all posts. Returns the seed examples on first run. */
export function loadPosts(): ScheduledPost[] {
  // localStorage only exists in the browser, not on the server.
  // Next.js renders pages on the server first, so guard against that.
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeds = seedPosts();
      savePosts(seeds);
      return seeds;
    }
    const parsed = JSON.parse(raw) as ScheduledPost[];
    return Array.isArray(parsed) ? parsed : [];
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
