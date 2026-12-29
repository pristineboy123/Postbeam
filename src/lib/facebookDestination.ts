/**
 * Facebook has two destinations in Postbeam:
 * - Page: automatic posting through Meta's Pages API.
 * - Profile: manual share. Meta removed the permission that let apps
 *   post to personal profiles in 2018, so Postbeam prepares the video
 *   and caption and the member taps share/post themselves. It must
 *   never be reported as posted until the member marks it shared.
 */
export type FacebookDestinationMode =
  | "page"
  | "profile-manual"
  | "choose-page"
  | "not-connected"
  | "reconnect"
  | "unknown";

export interface FacebookDestination {
  mode: FacebookDestinationMode;
  accountName: string | null;
  pageName: string | null;
  pageCount: number;
  label: string;
}

export interface FacebookStatusLike {
  connected?: boolean;
  reconnectRequired?: boolean;
  platforms?: { facebook?: boolean };
  pages?: Array<{ id?: string; name?: string }>;
  selectedPageId?: string | null;
  selectedPage?: { id?: string; name?: string } | null;
  needsPageSelection?: boolean;
  user?: { name?: string | null } | null;
}

export function classifyFacebookDestination(
  status: FacebookStatusLike | null | undefined,
  preferProfile = false,
): FacebookDestination {
  if (!status) {
    return { mode: "unknown", accountName: null, pageName: null, pageCount: 0, label: "Facebook" };
  }
  const accountName = status.user?.name ?? null;
  if (status.connected !== true || status.platforms?.facebook === false) {
    const mode = status.reconnectRequired ? "reconnect" : "not-connected";
    return { mode, accountName, pageName: null, pageCount: 0, label: "Facebook" };
  }
  const pages = Array.isArray(status.pages) ? status.pages : [];
  const selected =
    status.selectedPage ??
    pages.find((p) => p.id && p.id === status.selectedPageId) ??
    (pages.length === 1 ? pages[0] : null);
  if (preferProfile) {
    return {
      mode: "profile-manual",
      accountName,
      pageName: selected?.name ?? null,
      pageCount: pages.length,
      label: "Profile (manual share)",
    };
  }
  if (pages.length === 0) {
    return {
      mode: "profile-manual",
      accountName,
      pageName: null,
      pageCount: 0,
      label: "Profile (manual share)",
    };
  }
  if (status.needsPageSelection === true || (pages.length > 1 && !selected)) {
    return {
      mode: "choose-page",
      accountName,
      pageName: null,
      pageCount: pages.length,
      label: "Choose a Page or use profile",
    };
  }
  return {
    mode: "page",
    accountName,
    pageName: selected?.name ?? null,
    pageCount: pages.length,
    label: selected?.name ? `${selected.name} (automatic)` : "Page (automatic)",
  };
}

export type ManualShareState = "pending" | "shared" | "dismissed" | "expired";

export interface PublishResultLike {
  ok: boolean;
  url?: string;
  error?: string;
  note?: string;
  manual?: ManualShareState;
  at: string;
}

export const MANUAL_SHARE_EXPIRY_DAYS = 30;

export function manualPendingResult(now = new Date()): PublishResultLike {
  return {
    ok: false,
    manual: "pending",
    note: "Ready to share manually to your Facebook profile — not posted yet.",
    at: now.toISOString(),
  };
}

/** Transition a manual result; already-finished states never move again. */
export function transitionManualResult(
  current: PublishResultLike | undefined,
  next: Exclude<ManualShareState, "pending">,
  now = new Date(),
): PublishResultLike {
  if (current && current.manual && current.manual !== "pending") return current;
  return {
    ok: next === "shared",
    manual: next,
    note:
      next === "shared"
        ? "Shared manually to your Facebook profile."
        : next === "dismissed"
          ? "Manual Facebook share dismissed."
          : "Manual Facebook share expired before it was marked shared.",
    at: now.toISOString(),
  };
}

export function isManualPending(
  results: Record<string, PublishResultLike> | undefined | null,
): boolean {
  return results?.facebook?.manual === "pending";
}

/**
 * Overall status once a manual share is resolved: posted when anything
 * (including the manual share) succeeded, otherwise failed.
 */
export function statusAfterManualResolution(
  results: Record<string, PublishResultLike>,
): "posted" | "failed" {
  return Object.values(results).some((r) => r.ok) ? "posted" : "failed";
}

export function manualShareCaption(title: string, caption: string): string {
  return caption.trim() ? `${title.trim()}\n\n${caption.trim()}` : title.trim();
}
