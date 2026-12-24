
import type { PlatformId } from "./types";

export interface SuggestInput {
  fileName?: string | null;
  title?: string;
  caption?: string;
  platforms: PlatformId[];
  durationSeconds?: number | null;
  variant?: number;
}

export interface Suggestions {
  topic: string;
  bucket: string;
  titles: string[];
  hashtags: string[];
  caption: string;
}

const NOISE_WORDS = new Set([
  "final", "finalfinal", "v1", "v2", "v3", "v4", "v5", "copy", "edit",
  "edited", "export", "render", "output", "video", "vid", "clip",
  "mp4", "mov", "mkv", "webm", "avi", "hd", "4k", "1080p", "720p",
  "new", "untitled", "download", "whatsapp", "img", "mov001",
]);

/**
 * Hash / UUID / random-ID file names (e.g. 613003e556b874c...mp4 from a
 * phone or downloader) are not a topic. Reject those tokens so Beam never
 * builds titles out of them.
 */
export function isHashLikeToken(word: string): boolean {
  const w = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!w) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(word.toLowerCase())) return true;
  // Long hex strings, and long mixed alphanumeric strings with many digits.
  if (/^[0-9a-f]{12,}$/.test(w) && /\d/.test(w) && /[a-f]/.test(w)) return true;
  if (w.length >= 16 && /\d/.test(w) && /[a-z]/.test(w) && (w.match(/\d/g) ?? []).length >= 4) return true;
  if (/^\d{10,}$/.test(w)) return true;
  return false;
}

export function isHashLikeName(name: string): boolean {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").trim();
  if (!base) return true;
  const tokens = base.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const meaningful = tokens.filter(
    (t) => !isHashLikeToken(t) && !NOISE_WORDS.has(t.toLowerCase()) && /[a-zA-Z]{3,}/.test(t),
  );
  return meaningful.length === 0;
}

export function cleanFileName(fileName: string): string {
  return fileName
    .replace(/\.[a-z0-9]{2,5}$/i, "") 
    .replace(/([a-z])([A-Z])/g, "$1 $2") 
    .toLowerCase()
    .replace(/\b\d{4}[-_]\d{2}[-_]\d{2}\b/g, " ") 
    .replace(/\b\d{1,2}[-_]\d{1,2}[-_]\d{2,4}\b/g, " ")
    .replace(/[^a-z0-9$ ]+/g, " ") 
    .split(/\s+/)
    .filter((w) => w && !NOISE_WORDS.has(w) && !isHashLikeToken(w))
    .join(" ")
    .trim();
}

interface Bucket {
  id: string;
  keywords: string[];
  tags: string[];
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

function titleCase(text: string): string {
  return text.replace(/\b\w/g, (c) => c.toUpperCase());
}

function polishMoney(text: string): string {
  return text.replace(
    /\b(\d+(?:\.\d+)?)\s*(million|billion|thousand)\b/gi,
    (_m, num: string, unit: string) => `$${num} ${titleCase(unit)}`,
  );
}

function rotate<T>(items: T[], n: number): T[] {
  if (items.length === 0) return items;
  const shift = ((n % items.length) + items.length) % items.length;
  return [...items.slice(shift), ...items.slice(0, shift)];
}

const PLATFORM_TAGS: Record<PlatformId, string[]> = {
  youtube: ["#shorts", "#youtubeshorts"],
  tiktok: ["#fyp", "#foryoupage", "#tiktokmademewatch"],
  instagram: ["#reels", "#reelsinstagram", "#explorepage"],
  facebook: ["#facebookreels", "#reelsvideo"],
  x: ["#buildinpublic", "#creator"],
  linkedin: ["#leadership", "#business", "#creatoreconomy"],
};

export function suggestTitlesAndTags(input: SuggestInput): Suggestions {
  const variant = input.variant ?? 0;

  // Title first, then caption, file name last — and hash/UUID names never.
  const fromTitle = isHashLikeName(input.title ?? "") ? "" : cleanFileName(input.title ?? "");
  const fromCaption = cleanFileName(input.caption ?? "");
  const fromFile = isHashLikeName(input.fileName ?? "") ? "" : cleanFileName(input.fileName ?? "");
  const topic =
    fromTitle.length >= 3 ? fromTitle
    : fromCaption.length >= 3 ? fromCaption.split(/\s+/).slice(0, 8).join(" ")
    : fromFile;
  const allText = `${topic} ${cleanFileName(input.caption ?? "")}`.trim();
  const bucket = detectBucket(allText);

  const headline = polishMoney(titleCase(topic || "watch this"));
  const short = headline.length > 52 ? `${headline.slice(0, 49).trim()}…` : headline;
  const hasNumber = /\d/.test(topic);
  const startsWithHeShe = /^(he|she)\b/i.test(topic);
  const isQuestion = /^(how|why|what|when|where|who)\b/i.test(topic);
  const isShortVideo = (input.durationSeconds ?? 999) <= 65;

  const pool: string[] = [];

  pool.push(
    startsWithHeShe
      ? `${short}. Nobody Expected What Happened Next ${bucket.hook}`
      : `${short} ${bucket.hook} Nobody Expected This`,
  );
  pool.push(
    isQuestion
      ? `${short}? The Answer Will Shock You`
      : `What Really Happened With ${short}?`,
  );
  pool.push(
    hasNumber
      ? `${headline} — The Full Story Explained`
      : `3 Things Nobody Tells You About ${short}`,
  );
  pool.push(`POV: ${short}`);
  pool.push(
    isShortVideo
      ? `${short}… Wait for the End ${bucket.hook}`
      : `${short} — Watch Till the End`,
  );
  pool.push(`The Untold Story of ${short}`);
  pool.push(`${short}?! I Can't Believe This Is Real`);
  pool.push(`Why Everyone Is Talking About ${short}`);

  const titles = [...new Set(rotate(pool, variant * 2))].slice(0, 5);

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

  const captions = [
    `${headline} ${bucket.hook} Watch till the end — would you believe this? 👇`,
    `Nobody expected this ending ${bucket.hook} ${headline} 👇`,
    `${headline}… and it only gets crazier. Thoughts? 👇`,
  ];
  const caption = captions[variant % captions.length];

  return { topic, bucket: bucket.id, titles, hashtags, caption };
}
