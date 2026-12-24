/**
 * TikTok Direct Post choices the creator makes on the posting screen.
 * TikTok's Content Sharing Guidelines require: privacy manually selected
 * from creator_info privacy_level_options with NO default; comment/duet/
 * stitch manually turned on, none checked by default; commercial content
 * disclosure off by default, and if on, at least one brand option picked.
 */
export interface TikTokPostOptions {
  privacyLevel: string;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  commercialDisclosure: boolean;
  /** Promoting yourself / your own business (brand_organic_toggle). */
  yourBrand: boolean;
  /** Promoting a third party (brand_content_toggle). Cannot be private. */
  brandedContent: boolean;
}

export const TIKTOK_PRIVACY_LABELS: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Everyone (public)",
  MUTUAL_FOLLOW_FRIENDS: "Friends (mutual followers)",
  FOLLOWER_OF_CREATOR: "Followers",
  SELF_ONLY: "Only me (private)",
};

export function tiktokPrivacyLabel(value: string): string {
  return TIKTOK_PRIVACY_LABELS[value] ?? value;
}

/** Returns a plain-language problem, or null when the choices are valid. */
export function validateTikTokOptions(
  options: TikTokPostOptions | null | undefined,
): string | null {
  if (!options || !options.privacyLevel) {
    return "Choose who can see this TikTok post — TikTok requires you to pick a privacy level yourself.";
  }
  if (options.commercialDisclosure && !options.yourBrand && !options.brandedContent) {
    return "You turned on commercial content disclosure — tick \"Your brand\", \"Branded content\", or both.";
  }
  if (options.brandedContent && options.privacyLevel === "SELF_ONLY") {
    return "Branded content visibility cannot be set to private — choose Everyone or Friends for this TikTok post.";
  }
  return null;
}

export function parseTikTokOptions(value: unknown): TikTokPostOptions | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const privacyLevel = typeof v.privacyLevel === "string" ? v.privacyLevel : "";
  if (!privacyLevel) return null;
  return {
    privacyLevel,
    allowComment: v.allowComment === true,
    allowDuet: v.allowDuet === true,
    allowStitch: v.allowStitch === true,
    commercialDisclosure: v.commercialDisclosure === true,
    yourBrand: v.yourBrand === true,
    brandedContent: v.brandedContent === true,
  };
}
