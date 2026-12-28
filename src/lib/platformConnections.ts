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

export type ConnectionMap = Partial<Record<PlatformId, boolean>>;

interface StatusResponse {
  connected?: boolean;
  platforms?: { facebook?: boolean; instagram?: boolean };
  pages?: Array<unknown>;
  instagram?: unknown;
  needsPageSelection?: boolean;
}

async function fetchStatus(url: string): Promise<StatusResponse | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as StatusResponse;
  } catch {
    return null;
  }
}

/**
 * Live connection state per platform, from the same status endpoints the
 * Accounts page uses. A platform is only present in the map when its status
 * check actually answered — a failed check means "unknown", never a false
 * "not connected" popup.
 */
export async function fetchPlatformConnections(): Promise<ConnectionMap> {
  const [youtube, tiktok, meta, instagram, linkedin] = await Promise.all([
    fetchStatus("/api/auth/youtube/status"),
    fetchStatus("/api/auth/tiktok/status"),
    fetchStatus("/api/auth/meta/status"),
    fetchStatus("/api/auth/instagram/status"),
    fetchStatus("/api/auth/linkedin/status"),
  ]);

  const map: ConnectionMap = {};
  if (youtube) map.youtube = youtube.connected === true;
  if (tiktok) map.tiktok = tiktok.connected === true;
  if (meta) {
    const metaConnected = meta.connected === true;
    map.facebook =
      metaConnected &&
      meta.platforms?.facebook !== false &&
      Array.isArray(meta.pages) &&
      meta.pages.length > 0 &&
      meta.needsPageSelection !== true;
  }
  if (instagram) {
    map.instagram =
      instagram.connected === true && Boolean(instagram.instagram);
  }
  if (linkedin) map.linkedin = linkedin.connected === true;
  return map;
}

/** Selected platforms we positively know are not connected. */
export function unconnectedSelected(
  selected: PlatformId[],
  connections: ConnectionMap,
): PlatformId[] {
  return selected.filter(
    (id) => CONNECTABLE_PLATFORMS.includes(id) && connections[id] === false,
  );
}
