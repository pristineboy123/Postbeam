
import type { PlatformId } from "./types";

export interface AccountConnection {
  connected: boolean;
  handle: string | null;
  connectedAt: string | null;
}

export type Connections = Record<PlatformId, AccountConnection>;

const STORAGE_KEY = "postbeam-connections-v1";
export const CONNECTIONS_CHANGED_EVENT = "postbeam-connections-changed";

const NOT_CONNECTED: AccountConnection = {
  connected: false,
  handle: null,
  connectedAt: null,
};

export const DEFAULT_CONNECTIONS: Connections = {
  youtube: { ...NOT_CONNECTED },
  tiktok: { ...NOT_CONNECTED },
  instagram: { ...NOT_CONNECTED },
  facebook: { ...NOT_CONNECTED },
  x: { ...NOT_CONNECTED },
  linkedin: { ...NOT_CONNECTED },
};

export function loadConnections(): Connections {
  if (typeof window === "undefined") return DEFAULT_CONNECTIONS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONNECTIONS;
    const parsed = JSON.parse(raw) as Partial<Connections>;
    return {
      youtube: { ...NOT_CONNECTED, ...parsed.youtube },
      tiktok: { ...NOT_CONNECTED, ...parsed.tiktok },
      instagram: { ...NOT_CONNECTED, ...parsed.instagram },
      facebook: { ...NOT_CONNECTED, ...parsed.facebook },
      x: { ...NOT_CONNECTED, ...parsed.x },
      linkedin: { ...NOT_CONNECTED, ...parsed.linkedin },
    };
  } catch {
    return DEFAULT_CONNECTIONS;
  }
}

export function saveConnection(
  platform: PlatformId,
  connection: AccountConnection,
): Connections {
  const next = { ...loadConnections(), [platform]: connection };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(CONNECTIONS_CHANGED_EVENT));
  }
  return next;
}

export function isConnected(
  connections: Connections,
  platform: PlatformId,
): boolean {
  return connections[platform]?.connected === true;
}

export function connectedCount(connections: Connections): number {
  return Object.values(connections).filter((c) => c.connected).length;
}
