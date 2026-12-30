// Client polling intervals, tuned to keep Vercel Fluid Active CPU and
// Neon transfer inside the free allowances (Dec 2026 pause). Focus /
// tab-return refresh stays instant everywhere, so slower background
// polling does not make the app feel stale.

/** X-credit balance/history when nothing is being confirmed. */
export const X_CREDITS_POLL_MS = 60_000;
/** X-credit polling only while a purchase confirmation is pending. */
export const X_CREDITS_PENDING_POLL_MS = 3_000;
/** Support tickets (member) and Admin tickets auto-refresh. */
export const SUPPORT_POLL_MS = 60_000;
/** Posts refresh while a post is publishing or due within the window. */
export const POSTS_ACTIVE_POLL_MS = 60_000;
/** Posts refresh when nothing is scheduled/publishing soon. */
export const POSTS_IDLE_POLL_MS = 5 * 60_000;
/** A scheduled post counts as "soon" inside this window before its time. */
export const POSTS_DUE_SOON_MS = 10 * 60_000;

interface PollablePost {
  status: string;
  scheduledAt: string | null;
}

/**
 * How long to wait before the next /api/posts refresh. Fast (60s) only
 * while something is publishing or a scheduled post is due soon/overdue
 * (retrying); otherwise 5 minutes. The GitHub 5-minute scheduler ping
 * still fires due posts server-side regardless of any open tab.
 */
export function postsPollDelayMs(
  posts: readonly PollablePost[],
  now: number = Date.now(),
): number {
  const active = posts.some((post) => {
    if (post.status === "publishing") return true;
    if (post.status !== "scheduled" || !post.scheduledAt) return false;
    const when = new Date(post.scheduledAt).getTime();
    return Number.isFinite(when) && when <= now + POSTS_DUE_SOON_MS;
  });
  return active ? POSTS_ACTIVE_POLL_MS : POSTS_IDLE_POLL_MS;
}
