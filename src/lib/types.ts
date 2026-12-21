/**
 * types.ts — the "shapes" of our data.
 *
 * In TypeScript, a `type` describes what an object must look like.
 * If we try to create a post that is missing a title, TypeScript
 * will warn us before the app even runs. That saves a lot of bugs.
 */

/** The platforms: 4 live video platforms + X/LinkedIn coming soon. */
export type PlatformId =
  | "youtube"
  | "tiktok"
  | "instagram"
  | "facebook"
  | "x"
  | "linkedin";

/**
 * Where a post is in its life:
 * - "draft"     → saved, but not scheduled yet
 * - "scheduled" → will (in Phase 2) be published at `scheduledAt`
 * - "posted"    → marked as published
 */
export type PostStatus = "draft" | "scheduled" | "posted";

/**
 * Per-post performance numbers for ONE platform.
 * Filled automatically by the analytics adapters (analytics.ts)
 * once a channel is connected:
 *   YouTube   views / likes / comments / shares
 *   TikTok    views / likes / comments / shares
 *   Instagram views / likes / comments / shares / saves
 *   Facebook  views / reactions(=likes) / comments / shares
 *   X         views / likes / replies(=comments) / shares / reposts
 *   LinkedIn  views / reactions(=likes) / comments / shares / reposts
 * Reposts only exist where the platform supports them —
 * otherwise the field stays undefined and the UI shows "—".
 */
export interface PostMetrics {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  reposts?: number;
  saves?: number;
  /** ISO moment these numbers were last refreshed. */
  updatedAt: string;
}

/** One video post, ready for one or more platforms. */
export interface ScheduledPost {
  /** Unique id, e.g. "post_1712345678901_ab12" */
  id: string;
  title: string;
  caption: string;
  platforms: PlatformId[];
  status: PostStatus;
  /** ISO date string for when it should go out. Null for drafts. */
  scheduledAt: string | null;
  /** ISO date string for when the post was created here. */
  createdAt: string;
  /**
   * Name of the uploaded video file, e.g. "black-hole.mp4".
   * NOTE: in this MVP we only remember the file *name*.
   * The actual video file is too big for localStorage — in Phase 2
   * it will be uploaded to cloud storage (e.g. Supabase / S3).
   */
  /**
   * Optional first comment, posted right after the video
   * (great for hashtag groups). Auto-posting activates when
   * platform connections go live in Phase 2.
   */
  firstComment?: string;
  videoName: string | null;
  /** File size in bytes, just for display. */
  videoSize: number | null;
  /**
   * Performance per platform, once posted + channel connected.
   * Undefined for drafts/scheduled and until APIs connect.
   */
  metrics?: Partial<Record<PlatformId, PostMetrics>>;
  /**
   * True ONLY for the built-in example posts' demo numbers.
   * Sample metrics must always be labelled as sample in the UI
   * and never presented as the member's real analytics.
   */
  metricsSample?: boolean;
}

/** Everything the UI needs to know about one platform. */
export interface PlatformInfo {
  id: PlatformId;
  name: string;
  /** Brand colour, used for accents and calendar dots. */
  color: string;
  /** Real platform logo image, in public/platforms/. */
  logo: string;
  /** Short honest note about connecting this platform's API. */
  apiNote: string;
  /**
   * True for X + LinkedIn for now: visible in the UI with a
   * "Coming soon" badge, but NOT selectable or postable.
   * Pristine paused X because its API charges per post, which
   * could drain the budget; LinkedIn waits with it. Flip this
   * off (and add them back to Professional in plan.ts) at launch.
   */
  comingSoon?: boolean;
}

/**
 * The single list of platforms used everywhere in the app.
 * To add a platform later, add one entry here and add its id
 * to PlatformId above — the UI updates itself.
 */
export const PLATFORMS: PlatformInfo[] = [
  {
    id: "youtube",
    name: "YouTube",
    color: "#ff0033",
    logo: "/platforms/youtube.png",
    apiNote:
      "YouTube Data API v3. Connect with Google OAuth to read your channel and upload videos. Until Google audits Postbeam, API uploads may stay private.",
  },
  {
    id: "tiktok",
    name: "TikTok",
    color: "#25f4ee",
    logo: "/platforms/tiktok.png",
    apiNote:
      "TikTok Login Kit + Content Posting API. Connect on the Accounts page; until TikTok audits Postbeam, only app admins/testers can connect and API posts may stay private.",
  },
  {
    id: "instagram",
    name: "Instagram",
    color: "#e1306c",
    logo: "/platforms/instagram.png",
    apiNote:
      "Instagram through Meta: one Facebook login links your Page + Instagram professional account. Until Meta App Review approves publishing, only app admins/testers can connect.",
  },
  {
    id: "facebook",
    name: "Facebook",
    color: "#1877f2",
    logo: "/platforms/facebook.png",
    apiNote:
      "Facebook through Meta: connect your Page (and linked Instagram) with one login. Until Meta App Review approves publishing, only app admins/testers can connect.",
  },
  {
    id: "x",
    name: "X",
    comingSoon: true,
    color: "#000000",
    logo: "/platforms/x.png",
    apiNote:
      "Coming soon. We are pausing X while we work out its API costs — X charges per post (more for posts with links), and we want pricing to stay fair before switching it on. The connection code is already installed for launch."
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    comingSoon: true,
    color: "#0a66c2",
    logo: "/platforms/linkedin.png",
    apiNote:
      "Coming soon. LinkedIn needs a developer app and approval for posting permissions before Postbeam may post to your profile or a Company Page you manage. The connection code is already installed for launch."
  },
];

/** Helper: look up a platform's info by id. */
export function platformInfo(id: PlatformId): PlatformInfo {
  const found = PLATFORMS.find((p) => p.id === id);
  // This can only happen if the data is corrupted, so fail loudly.
  if (!found) throw new Error(`Unknown platform: ${id}`);
  return found;
}
