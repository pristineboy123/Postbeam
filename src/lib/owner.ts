/**
 * owner.ts — who is allowed to see the Admin owner panel.
 *
 * Admin is for Pristine only, never for members. The ONLY way
 * in is signing in with Google using the owner email below
 * (checked server-side in lib/server/auth.ts; the
 * POSTBEAM_OWNER_EMAIL environment variable overrides this
 * value). There is no preview unlock link anymore — it was
 * removed at the owner's direction so nobody else can ever
 * open Admin.
 */

/**
 * The owner's main controlling email for Postbeam, supplied
 * by Pristine on 2026-12-20. Only a Google sign-in with this
 * exact email sees Admin.
 */
export const OWNER_EMAIL: string = "postbeamhq@gmail.com";

export const OWNER_CHANGED_EVENT = "postbeam-owner-changed";

/**
 * Owner access is determined by the server-side Google session, not
 * localStorage. Keep this client helper false so retired unlock code
 * cannot grant Admin access.
 */
export function isOwnerUnlocked(): boolean {
  return false;
}

/**
 * Remove the old preview-unlock flag from browsers that used it,
 * so the retired unlock can never show Admin again.
 */
export function clearLegacyOwnerUnlock(): void {
  try {
    window.localStorage.removeItem("postbeam-owner");
  } catch {
    // Private browsing can block localStorage — nothing to clear.
  }
}
