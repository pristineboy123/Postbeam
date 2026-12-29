import type { PostStatus, PublishResult } from "./types";

/**
 * Derive the status a member should SEE from the stored status plus the
 * per-platform results. The stored status is also the scheduler's retry
 * state ("failed" + next attempt), so between retries it can say failed
 * even though YouTube/Instagram already posted and Facebook is waiting
 * for a manual share. Results win over that internal state:
 * - Facebook manual share pending  -> "manual" (Ready to share)
 * - anything posted                -> "posted" (partial if something failed)
 * - nothing posted                 -> stored status stands (honest Failed)
 */
export function derivePostStatus(
  stored: string,
  results: Record<string, PublishResult> | undefined | null,
): PostStatus {
  const entries = Object.values(results ?? {});
  if (entries.some((r) => r.manual === "pending")) return "manual";
  if (entries.some((r) => r.ok)) return "posted";
  switch (stored) {
    case "posted":
    case "failed":
    case "publishing":
    case "manual":
    case "draft":
      return stored;
    default:
      return "scheduled";
  }
}

/** Posted somewhere, failed somewhere else (manual pending is not a failure). */
export function isPartialResult(
  results: Record<string, PublishResult> | undefined | null,
): boolean {
  const entries = Object.values(results ?? {});
  return (
    entries.some((r) => r.ok) &&
    entries.some((r) => !r.ok && !r.manual)
  );
}
