/**
 * YouTube choices made on the Create Post / Bulk screen: description,
 * tags, format (Shorts adds #Shorts) and privacy. Create defaults to
 * Public + Shorts; posts scheduled before these options existed carry
 * no options and keep the old behaviour (public, caption as
 * description, no tags, no #Shorts added).
 */
export type YouTubePrivacy = "private" | "unlisted" | "public";
export type YouTubeFormat = "shorts" | "long";

export interface YouTubePostOptions {
  /** Blank = use the post caption as the YouTube description. */
  description: string;
  /** Comma separated, as typed. */
  tags: string;
  privacy: YouTubePrivacy;
  format: YouTubeFormat;
}

export const DEFAULT_YOUTUBE_OPTIONS: YouTubePostOptions = {
  description: "",
  tags: "",
  privacy: "public",
  format: "shorts",
};

export function parseYouTubeOptions(value: unknown): YouTubePostOptions | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  return {
    description: typeof v.description === "string" ? v.description.slice(0, 5000) : "",
    tags: typeof v.tags === "string" ? v.tags.slice(0, 1000) : "",
    privacy:
      v.privacy === "private" || v.privacy === "unlisted" || v.privacy === "public"
        ? v.privacy
        : "public",
    format: v.format === "long" ? "long" : "shorts",
  };
}

export function parseYouTubeTags(tags: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags.split(",")) {
    const tag = raw.trim().replace(/^#+/, "").trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
    if (out.length >= 30) break;
  }
  return out;
}

export function validateYouTubeOptions(
  options: YouTubePostOptions | null | undefined,
): string | null {
  if (!options) return null;
  if (options.description.length > 5000) {
    return "YouTube descriptions must be 5,000 characters or fewer.";
  }
  const tags = parseYouTubeTags(options.tags);
  if (tags.join("").length > 500) {
    return "YouTube tags are too long together — keep them under 500 characters in total.";
  }
  return null;
}

export interface ResolvedYouTubeUpload {
  title: string;
  description: string;
  tags: string[];
  privacyStatus: YouTubePrivacy;
}

/** Map post title/caption + options to the exact YouTube upload fields. */
export function resolveYouTubeUpload(input: {
  title: string;
  caption: string;
  options?: YouTubePostOptions | null;
}): ResolvedYouTubeUpload {
  const options = input.options ?? null;
  const shorts = options?.format === "shorts";
  let title = input.title.trim();
  if (shorts && !/#shorts/i.test(title)) {
    const suffix = " #Shorts";
    title = `${title.slice(0, 100 - suffix.length).trim()}${suffix}`;
  } else {
    title = title.slice(0, 100);
  }
  let description = (options?.description.trim() || input.caption.trim()).slice(0, 5000);
  if (shorts && !/#shorts/i.test(description)) {
    description = `${description}\n\n#Shorts`.trim().slice(0, 5000);
  }
  return {
    title,
    description,
    tags: options ? parseYouTubeTags(options.tags) : [],
    privacyStatus: options?.privacy ?? "public",
  };
}
