
import { PLATFORMS, type PlatformId } from "./types";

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
  avatarDataUrl: string | null;
  notifications: NotificationPrefs;
  defaultPlatforms: PlatformId[];
  defaultHashtags: string;
  socialHandles: Partial<Record<PlatformId, string>>;
}

export const DEFAULT_PROFILE: Profile = {
  name: "",
  username: "",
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
export const PROFILE_CHANGED_EVENT = "postbeam-profile-changed";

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
      defaultPlatforms: (parsed.defaultPlatforms ?? DEFAULT_PROFILE.defaultPlatforms).filter(
        (id) => !PLATFORMS.find((platform) => platform.id === id)?.comingSoon,
      ),
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: Profile): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  window.dispatchEvent(new Event(PROFILE_CHANGED_EVENT));
}
