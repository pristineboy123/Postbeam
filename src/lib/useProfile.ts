"use client";

/**
 * useProfile.ts — React hook for the member's profile.
 * Loads from localStorage on mount and reloads whenever the
 * profile is saved anywhere (e.g. the Profile page), so the
 * sidebar name/picture update live.
 */

import { useEffect, useState } from "react";
import {
  DEFAULT_PROFILE,
  loadProfile,
  PROFILE_CHANGED_EVENT,
  type Profile,
} from "./profile";

export function useProfile(): Profile {
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);

  useEffect(() => {
    const refresh = () => setProfile(loadProfile());
    refresh();
    window.addEventListener(PROFILE_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROFILE_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  return profile;
}
