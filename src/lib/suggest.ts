/**
 * suggest.ts — Beam's title + hashtag suggestion engine.
 *
 * HOW IT WORKS TODAY (no AI API key yet):
 *   1. Clean the video file name ("he-found-10-million-gas.mp4"
 *      becomes "he found 10 million gas").
 *   2. Read any title/caption the user already typed.
 *   3. Detect the topic (money, animals, food, ...) from keywords.
 *   4. Build title options from proven Shorts hook styles
 *      (curiosity, question, number, POV, "wait for the end").
 *   5. Mix topic hashtags with platform hashtags (#fyp, #shorts...).
 *
 * UPGRADE PATH: when Postbeam connects a real AI vision API
 * (the AI "watches" frames of the video), only the inside of
 * suggestTitlesAndTags() changes — the page keeps calling it
 * the same way. That is the power of keeping logic in one file.
 */

import type { PlatformId } from "./types";

/** What the Create page sends into the engine. */
export interface SuggestInput {
  /** Uploaded file name, e.g. "he-found-10-million-gas.mp4". */
  fileName?: string | null;
  /** Title the user already typed (may be empty). */
  title?: string;
  /** Caption the user already typed (may be empty). */
  caption?: string;
  /** Platforms picked on the Create page. */
  platforms: PlatformId[];
  /** Video length in seconds, if the preview has loaded it. */
  durationSeconds?: number | null;
  /** 0 = first suggestions. "Regenerate" sends 1, 2, 3... to shuffle. */
  variant?: number;
}

/** What the engine gives back to the page. */
export interface Suggestions {
  /** The cleaned topic words we found, e.g. "he found 10 million gas". */
  topic: string;
  /** Topic bucket we detected, e.g. "money". */
  bucket: string;
  /** 5 title options, best hook styles first. */
  titles: string[];
  /** 8–12 hashtags, each starting with #. */
  hashtags: string[];
  /** One ready-to-use caption line (without hashtags). */
  caption: string;
}

// ------------------------------------------------------------------
// 1. Cleaning the file name
// ------------------------------------------------------------------

/** Words that are file-management noise, not part of the story. */
const NOISE_WORDS = new Set([
  "final", "finalfinal", "v1", "v2", "v3", "v4", "v5", "copy", "edit",
  "edited", "export", "render", "output", "video", "vid", "clip",
  "mp4", "mov", "mkv", "webm", "avi", "hd", "4k", "1080p", "720p",
  "new", "untitled", "download", "whatsapp", "img", "mov001",
]);

/**
 * Turn a file name into clean topic words.
 * "He_Found-10-Million-GAS (final v2) 2026-12-20.mp4"
 *   → "he found 10 million gas"
 */
export function cleanFileName(fileName: string): string {
  return fileName
    .replace(/\.[a-z0-9]{2,5}$/i, "") // drop extension (.mp4)
    .replace(/([a-z])([A-Z])/g, "$1 $2") // camelCase → two words
    .toLowerCase()
    .replace(/\b\d{4}[-_]\d{2}[-_]\d{2}\b/g, " ") // dates 2026-12-20
    .replace(/\b\d{1,2}[-_]\d{1,2}[-_]\d{2,4}\b/g, " ")
    .replace(/[^a-z0-9$ ]+/g, " ") // separators → spaces
    .split(/\s+/)
    .filter((w) => w && !NOISE_WORDS.has(w))
    .join(" ")
    .trim();
}

// ------------------------------------------------------------------
// 2. Topic buckets — keyword lists + ready hashtags per topic
// ------------------------------------------------------------------

interface Bucket {
  id: string;
  keywords: string[];
  tags: string[];
  /** Extra hook words that fit this topic. */
  hook: string;
}

const BUCKETS: Bucket[] = [
  {
    id: "money",
    keywords: ["money", "million", "billion", "cash", "dollar", "dollars", "rich", "bank", "save", "saving", "invest", "penny", "pennies", "paid", "price", "bought", "sold", "business", "profit", "gas", "gold", "treasure"],
    tags: ["#moneystory", "#money", "#cash", "#rich", "#finance", "#truestory"],
    hook: "💰",
  },
  {
    id: "animals",
    keywords: ["cat", "dog", "lion", "elephant", "bird", "fish", "snake", "horse", "monkey", "pet", "puppy", "kitten", "shark", "bear", "dragon"],
    tags: ["#animals", "#cuteanimals", "#petsoftiktok", "#animalsoftiktok", "#funnyanimals"],
    hook: "🐾",
  },
  {
    id: "food",
    keywords: ["food", "cook", "cooking", "recipe", "eat", "eating", "pizza", "burger", "chicken", "cake", "chef", "kitchen", "taste", "restaurant"],
    tags: ["#foodtok", "#foodie", "#cooking", "#recipe", "#yummy"],
    hook: "🍽️",
  },
  {
    id: "travel",
    keywords: ["travel", "japan", "paris", "london", "beach", "flight", "hotel", "city", "country", "trip", "vacation", "island"],
    tags: ["#travel", "#traveltok", "#wanderlust", "#vacation", "#explore"],
    hook: "✈️",
  },
  {
    id: "tech",
    keywords: ["phone", "iphone", "computer", "ai", "robot", "app", "code", "coding", "tech", "internet", "gadget", "camera"],
    tags: ["#tech", "#techtok", "#ai", "#gadgets", "#innovation"],
    hook: "🤖",
  },
  {
    id: "fitness",
    keywords: ["gym", "workout", "fitness", "muscle", "run", "running", "exercise", "weight", "strong", "training"],
    tags: ["#fitness", "#gymtok", "#workout", "#gymmotivation", "#fit"],
    hook: "💪",
  },
  {
    id: "comedy",
    keywords: ["funny", "laugh", "joke", "prank", "falls", "fall", "fail", "fails", "oops", "hilarious", "comedy"],
    tags: ["#funny", "#comedy", "#funnyvideos", "#laugh", "#humor"],
    hook: "😂",
  },
  {
    id: "story",
    keywords: ["story", "he", "she", "man", "woman", "boy", "girl", "caught", "stole", "escape", "prison", "secret", "never", "nobody", "found", "invented", "history", "empire", "war", "king"],
    tags: ["#truestory", "#storytime", "#didyouknow", "#history", "#plottwist"],
    hook: "😳",
  },
  {
    id: "education",
    keywords: ["how", "why", "learn", "science", "brain", "space", "black", "hole", "earth", "school", "explain", "facts", "what", "happens"],
    tags: ["#didyouknow", "#learnontiktok", "#science", "#facts", "#education"],
    hook: "🧠",
  },
  {
    id: "music",
    keywords: ["music", "song", "sing", "singing", "dance", "dancing", "guitar", "piano", "beat"],
    tags: ["#music", "#dance", "#song", "#musicvideo", "#dancetok"],
    hook: "🎵",
  },
  {
    id: "sports",
    keywords: ["football", "soccer", "basketball", "goal", "match", "player", "sport", "sports", "race", "boxing"],
    tags: ["#sports", "#football", "#sportstok", "#goals", "#athlete"],
    hook: "⚽",
  },
  {
    id: "beauty",
    keywords: ["makeup", "beauty", "fashion", "hair", "dress", "style", "skin", "outfit"],
    tags: ["#beauty", "#makeup", "#fashion", "#grwm", "#style"],
    hook: "✨",
  },
  {
    id: "business",
    keywords: ["business", "startup", "marketing", "sell", "selling", "customer", "brand", "entrepreneur", "hustle"],
    tags: ["#business", "#entrepreneur", "#marketing", "#smallbusiness", "#hustle"],
    hook: "📈",
  },
];

const FALLBACK_BUCKET: Bucket = {
  id: "general",
  keywords: [],
  tags: ["#viralvideo", "#trending", "#mustwatch", "#wow"],
  hook: "👀",
};

/** Pick the bucket whose keywords appear most in the text. */
function detectBucket(text: string): Bucket {
  const words = new Set(text.split(/\s+/));
  let best = FALLBACK_BUCKET;
  let bestScore = 0;
  for (const bucket of BUCKETS) {
    const score = bucket.keywords.filter((k) => words.has(k)).length;
    if (score > bestScore) {
      best = bucket;
      bestScore = score;
    }
  }
  return best;
}

// ------------------------------------------------------------------
// 3. Small text helpers
// ------------------------------------------------------------------

/** "he found 10 million gas" → "He Found 10 Million Gas" */
function titleCase(text: string): string {
  return text.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** "10 million" → "$10 Million" when the topic is clearly money. */
function polishMoney(text: string): string {
  return text.replace(
    /\b(\d+(?:\.\d+)?)\s*(million|billion|thousand)\b/gi,
    (_m, num: string, unit: string) => `$${num} ${titleCase(unit)}`,
  );
}

/** Rotate an array by `n` — this is how "Regenerate" shuffles. */
function rotate<T>(items: T[], n: number): T[] {
  if (items.length === 0) return items;
  const shift = ((n % items.length) + items.length) % items.length;
  return [...items.slice(shift), ...items.slice(0, shift)];
}

/** Hashtags each platform rewards. */
const PLATFORM_TAGS: Record<PlatformId, string[]> = {
  youtube: ["#shorts", "#youtubeshorts"],
  tiktok: ["#fyp", "#foryoupage", "#tiktokmademewatch"],
  instagram: ["#reels", "#reelsinstagram", "#explorepage"],
  facebook: ["#facebookreels", "#reelsvideo"],
  // X rewards short, topical tags — keep them sparing.
  x: ["#buildinpublic", "#creator"],
  // LinkedIn rewards professional, topic-led tags.
  linkedin: ["#leadership", "#business", "#creatoreconomy"],
};

// ------------------------------------------------------------------
// 4. The main engine
// ------------------------------------------------------------------

export function suggestTitlesAndTags(input: SuggestInput): Suggestions {
  const variant = input.variant ?? 0;

  // Topic words: prefer what the user typed, else the file name.
  const fromTitle = cleanFileName(input.title ?? "");
  const fromFile = cleanFileName(input.fileName ?? "");
  const topic = fromTitle.length >= 3 ? fromTitle : fromFile;
  const allText = `${topic} ${cleanFileName(input.caption ?? "")}`.trim();
  const bucket = detectBucket(allText);

  // A readable headline version of the topic.
  const headline = polishMoney(titleCase(topic || "watch this"));
  const short = headline.length > 52 ? `${headline.slice(0, 49).trim()}…` : headline;
  const hasNumber = /\d/.test(topic);
  const startsWithHeShe = /^(he|she)\b/i.test(topic);
  const isQuestion = /^(how|why|what|when|where|who)\b/i.test(topic);
  const isShortVideo = (input.durationSeconds ?? 999) <= 65;

  // --- Title options, in proven hook styles ----------------------
  const pool: string[] = [];

  // 1. Curiosity hook — the PristinesFilm style.
  pool.push(
    startsWithHeShe
      ? `${short}. Nobody Expected What Happened Next ${bucket.hook}`
      : `${short} ${bucket.hook} Nobody Expected This`,
  );
  // 2. Question hook.
  pool.push(
    isQuestion
      ? `${short}? The Answer Will Shock You`
      : `What Really Happened With ${short}?`,
  );
  // 3. Number / searchable (great for YouTube search).
  pool.push(
    hasNumber
      ? `${headline} — The Full Story Explained`
      : `3 Things Nobody Tells You About ${short}`,
  );
  // 4. POV hook (great for TikTok / Reels).
  pool.push(`POV: ${short}`);
  // 5. Wait-for-the-end hook.
  pool.push(
    isShortVideo
      ? `${short}… Wait for the End ${bucket.hook}`
      : `${short} — Watch Till the End`,
  );
  // Extra variants so Regenerate has fresh material.
  pool.push(`The Untold Story of ${short}`);
  pool.push(`${short}?! I Can't Believe This Is Real`);
  pool.push(`Why Everyone Is Talking About ${short}`);

  // First run shows the 5 main styles in order; Regenerate rotates.
  const titles = [...new Set(rotate(pool, variant * 2))].slice(0, 5);

  // --- Hashtags: topic tags + platform tags + topic words --------
  const topicTags = topic
    .split(/\s+/)
    .filter((w) => w.length > 3 && !/^\d+$/.test(w))
    .slice(0, 3)
    .map((w) => `#${w.replace(/[^a-z0-9]/g, "")}`);

  const platformTags = input.platforms.flatMap((p) => PLATFORM_TAGS[p]);
  const hashtags = [
    ...new Set([
      ...rotate(bucket.tags, variant),
      ...topicTags,
      ...platformTags,
      "#viral",
    ]),
  ].slice(0, 12);

  // --- One caption line ------------------------------------------
  const captions = [
    `${headline} ${bucket.hook} Watch till the end — would you believe this? 👇`,
    `Nobody expected this ending ${bucket.hook} ${headline} 👇`,
    `${headline}… and it only gets crazier. Thoughts? 👇`,
  ];
  const caption = captions[variant % captions.length];

  return { topic, bucket: bucket.id, titles, hashtags, caption };
}
