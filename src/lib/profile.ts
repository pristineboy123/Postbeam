/**
 * profile.ts — the member's personal profile.
 *
 * Stored in localStorage for this MVP, so edits on the Profile
 * page survive refreshes and show up in the sidebar/dashboard.
 * When real sign-in + a database arrive, only this file changes.
 *
 * NOTE: Postbeam has no passwords at all — sign-in is Google
 * or Apple only, so there is nothing password-related to store.
 */

import { PLATFORMS, type PlatformId } from "./types";

/** Which emails/alerts the member wants. */
export interface NotificationPrefs {
  postPublished: boolean;
  postFailed: boolean;
  weeklySummary: boolean;
}

export interface Profile {
  name: string;
  username: string;
  email: string;
  bio: string;
  timezone: string;
  /**
   * The member's own profile picture as a small data URL,
   * or null → show the default red Postbeam P (Avatar.tsx).
   */
  avatarDataUrl: string | null;
  notifications: NotificationPrefs;
  /** Platforms ticked by default on the Create post page. */
  defaultPlatforms: PlatformId[];
  /** Hashtags added by default to new captions. */
  defaultHashtags: string;
  /** Public handles per platform, shown on the link-in-bio page. */
  socialHandles: Partial<Record<PlatformId, string>>;
}

export const DEFAULT_PROFILE: Profile = {
  name: "Pristine",
  username: "pristine",
  email: "",
  bio: "",
  timezone: "Africa/Lagos",
  avatarDataUrl: null,
  notifications: {
    postPublished: true,
    postFailed: true,
    weeklySummary: false,
  },
  defaultPlatforms: ["youtube"],
  defaultHashtags: "",
  socialHandles: {},
};

const STORAGE_KEY = "postbeam-profile-v1";
/** Event fired when the profile changes, so open pages re-render. */
export const PROFILE_CHANGED_EVENT = "postbeam-profile-changed";

/** Load the profile, filling any missing fields with defaults. */
export function loadProfile(): Profile {
  if (typeof window === "undefined") return DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<Profile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      notifications: { ...DEFAULT_PROFILE.notifications, ...parsed.notifications },
      socialHandles: { ...DEFAULT_PROFILE.socialHandles, ...parsed.socialHandles },
      // Coming-soon platforms (X, LinkedIn) can never be defaults,
      // even if an older saved profile had them ticked.
      defaultPlatforms: (parsed.defaultPlatforms ?? DEFAULT_PROFILE.defaultPlatforms).filter(
        (id) => !PLATFORMS.find((platform) => platform.id === id)?.comingSoon,
      ),
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

/** Save the profile and tell every open page about the change. */
export function saveProfile(profile: Profile): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  window.dispatchEvent(new Event(PROFILE_CHANGED_EVENT));
}
