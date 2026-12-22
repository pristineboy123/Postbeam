"use client";

/**
 * useProfile.ts — React hook for the member's profile.
 * Loads from localStorage on mount and reloads whenever the
 * profile is saved anywhere (e.g. the Profile page), so the
 * sidebar name/picture update live.
 *
 * Identity rule: when the local profile fields are blank, the
 * signed-in member's REAL Google name/email/picture (from
 * /api/auth/session) fill them — every member sees their own
 * name, never a default name.
 */

import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_PROFILE,
  loadProfile,
  PROFILE_CHANGED_EVENT,
  type Profile,
} from "./profile";
import { useSession } from "./useSession";

export function useProfile(): Profile {
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const session = useSession();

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

  return useMemo(() => {
    const user = session?.signedIn ? session.user : null;
    if (!user) return profile;
    const derivedUsername = user.email
      .split("@")[0]
      .replace(/[^a-zA-Z0-9_]/g, "")
      .toLowerCase();
    return {
      ...profile,
      name: profile.name || user.name || "",
      email: profile.email || user.email || "",
      username: profile.username || derivedUsername,
      avatarDataUrl: profile.avatarDataUrl || user.picture || null,
    };
  }, [profile, session]);
}
