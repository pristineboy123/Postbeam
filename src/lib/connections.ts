/**
 * connections.ts — which social accounts are connected to Postbeam.
 *
 * TODAY: YouTube, Facebook + Instagram (one Meta login) and
 * TikTok have real OAuth connections. The Accounts page records
 * only public handle + date here after the server confirms each
 * connection. X/LinkedIn read { connected: false } (coming soon).
 *
 * The analytics adapters in analytics.ts read connected accounts
 * through server routes automatically.
 *
 * ⚠️ SECURITY: OAuth access/refresh TOKENS must NEVER live in
 * localStorage (any script on the page could steal them).
 * Tokens belong on the server, encrypted, tied to the member's
 * account. This file only stores harmless display info:
 * connected yes/no, the public handle, and when it connected.
 */

import type { PlatformId } from "./types";

export interface AccountConnection {
  connected: boolean;
  /** Public handle, e.g. "@pristinesfilm". Null until connected. */
  handle: string | null;
  /** ISO date the account connected. Null until connected. */
  connectedAt: string | null;
}

export type Connections = Record<PlatformId, AccountConnection>;

const STORAGE_KEY = "postbeam-connections-v1";
/** Event fired when connections change, so open pages re-render. */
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

/** Load connection states, defaulting to "none connected". */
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

/**
 * Record a connection change for display. The OAuth callback
 * itself is server-side; the Accounts page calls this after the
 * status route confirms the real connection.
 */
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

/** Is this platform connected right now? */
export function isConnected(
  connections: Connections,
  platform: PlatformId,
): boolean {
  return connections[platform]?.connected === true;
}

/** How many accounts are connected (dashboard stat). */
export function connectedCount(connections: Connections): number {
  return Object.values(connections).filter((c) => c.connected).length;
}
