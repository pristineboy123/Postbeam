import type { PlatformId } from "@/lib/types";

/** Platforms a member can actually link today (X is coming soon). */
export const CONNECTABLE_PLATFORMS: PlatformId[] = [
  "youtube",
  "tiktok",
  "instagram",
  "facebook",
  "linkedin",
];

/** Direct connect flow per platform (same links the Accounts page uses). */
export const CONNECT_HREFS: Partial<Record<PlatformId, string>> = {
  youtube: "/api/auth/youtube/start",
  tiktok: "/api/auth/tiktok/start",
  facebook: "/api/auth/meta/start?platform=facebook",
  instagram: "/api/auth/instagram/start",
  linkedin: "/api/auth/linkedin/start",
};

/**
 * Why a selected platform cannot publish yet. "Connected" and "ready to
 * publish" are different states — Facebook in particular can be connected
 * with no Page (Postbeam posts to Pages, not personal profiles) or with
 * several Pages and none chosen as the posting Page. Collapsing those into
 * "not connected" told members whose Accounts card correctly showed
 * "✓ Connected · No Page yet" that Facebook was not connected at all.
 */
export type PlatformIssueKind =
  | "not-connected"
  | "reconnect"
  | "facebook-no-page"
  | "facebook-choose-page";

export interface PlatformIssue {
  id: PlatformId;
  kind: PlatformIssueKind;
  /** Connected account name, when the status endpoint reported one. */
  accountName?: string | null;
  /** Number of Facebook Pages on the connection (choose-page only). */
  pageCount?: number;
}

/**
 * Per-platform readiness: an issue when the platform cannot publish, null
 * when it is ready, and absent when the status check did not answer —
 * unknown must never become a false popup.
 */
export type PlatformIssueMap = Partial<Record<PlatformId, PlatformIssue | null>>;

export interface PlatformStatusResponse {
  connected?: boolean;
  reconnectRequired?: boolean;
  platforms?: { facebook?: boolean; instagram?: boolean };
  pages?: Array<unknown>;
  selectedPageId?: string | null;
  selectedPage?: unknown;
  needsPageSelection?: boolean;
  user?: { name?: string | null } | null;
}

/** Simple platforms: connected means ready; expired means reconnect. */
export function classifySimpleStatus(
  id: PlatformId,
  status: PlatformStatusResponse | null,
): PlatformIssue | null | undefined {
  if (!status) return undefined;
  if (status.connected === true) return null;
  return {
    id,
    kind: status.reconnectRequired === true ? "reconnect" : "not-connected",
  };
}

/**
 * Facebook readiness from the Meta status shape. The account being
 * connected is checked separately from Page readiness, mirroring the
 * Accounts card (connected = account linked, Page shown as its own state).
 */
export function classifyFacebookStatus(
  status: PlatformStatusResponse | null,
): PlatformIssue | null | undefined {
  if (!status) return undefined;
  if (status.connected !== true) {
    return {
      id: "facebook",
      kind: status.reconnectRequired === true ? "reconnect" : "not-connected",
    };
  }
  // Facebook was disconnected on its own while the Meta connection remains.
  if (status.platforms?.facebook === false) {
    return { id: "facebook", kind: "not-connected" };
  }
  const accountName = status.user?.name ?? null;
  const pages = Array.isArray(status.pages) ? status.pages : [];
  if (pages.length === 0) {
    return { id: "facebook", kind: "facebook-no-page", accountName };
  }
  const hasSelectedPage = Boolean(status.selectedPage || status.selectedPageId);
  if (status.needsPageSelection === true || (pages.length > 1 && !hasSelectedPage)) {
    return {
      id: "facebook",
      kind: "facebook-choose-page",
      accountName,
      pageCount: pages.length,
    };
  }
  return null;
}

async function fetchStatus(url: string): Promise<PlatformStatusResponse | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as PlatformStatusResponse;
  } catch {
    return null;
  }
}

/**
 * Live publish-readiness per platform, from the same status endpoints the
 * Accounts page uses.
 */
export async function fetchPlatformIssues(): Promise<PlatformIssueMap> {
  const [youtube, tiktok, meta, instagram, linkedin] = await Promise.all([
    fetchStatus("/api/auth/youtube/status"),
    fetchStatus("/api/auth/tiktok/status"),
    fetchStatus("/api/auth/meta/status"),
    fetchStatus("/api/auth/instagram/status"),
    fetchStatus("/api/auth/linkedin/status"),
  ]);

  const map: PlatformIssueMap = {};
  const set = (id: PlatformId, issue: PlatformIssue | null | undefined) => {
    if (issue !== undefined) map[id] = issue;
  };
  set("youtube", classifySimpleStatus("youtube", youtube));
  set("tiktok", classifySimpleStatus("tiktok", tiktok));
  set("facebook", classifyFacebookStatus(meta));
  set("instagram", classifySimpleStatus("instagram", instagram));
  set("linkedin", classifySimpleStatus("linkedin", linkedin));
  return map;
}

/** Selected platforms we positively know cannot publish yet, and why. */
export function platformIssuesSelected(
  selected: PlatformId[],
  issues: PlatformIssueMap,
): PlatformIssue[] {
  return selected
    .filter((id) => CONNECTABLE_PLATFORMS.includes(id))
    .map((id) => issues[id])
    .filter((issue): issue is PlatformIssue => Boolean(issue));
}
