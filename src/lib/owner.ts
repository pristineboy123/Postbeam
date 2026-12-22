
export const OWNER_EMAIL: string = "postbeamhq@gmail.com";

export function clearLegacyOwnerUnlock(): void {
  try {
    window.localStorage.removeItem("postbeam-owner");
  } catch {
  }
}
