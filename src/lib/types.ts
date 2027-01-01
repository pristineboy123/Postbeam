
export type PlatformId =
  | "youtube"
  | "tiktok"
  | "instagram"
  | "facebook"
  | "x"
  | "snapchat";

export type PostStatus = "draft" | "scheduled" | "posted" | "publishing" | "failed" | "manual";

export interface PublishResult {
  ok: boolean;
  url?: string;
  error?: string;
  note?: string;
  /** Facebook profile manual-share state; pending is neither posted nor failed. */
  manual?: "pending" | "shared" | "dismissed" | "expired";
  at: string;
}

export interface PostMetrics {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  reposts?: number;
  saves?: number;
  updatedAt: string;
}

export interface ScheduledPost {
  id: string;
  title: string;
  caption: string;
  platforms: PlatformId[];
  status: PostStatus;
  scheduledAt: string | null;
  createdAt: string;
  firstComment?: string;
  videoName: string | null;
  videoSize: number | null;
  metrics?: Partial<Record<PlatformId, PostMetrics>>;
  server?: boolean;
  publishError?: string;
  publishResults?: Record<string, PublishResult>;
  facebookDestination?: "page" | "profile" | null;
  youtubeOptions?: import("./youtubeOptions").YouTubePostOptions | null;
  manualExpiresAt?: string | null;
  /** Small cover image kept for history after the large video file is auto-deleted. */
  coverUrl?: string | null;
}

export interface PlatformInfo {
  id: PlatformId;
  name: string;
  color: string;
  logo: string;
  apiNote: string;
  comingSoon?: boolean;
}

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
      "Facebook Page posts automatically. No Page? Postbeam prepares a manual share for your profile — Meta does not allow apps to auto-post to personal profiles. Until Meta App Review approves publishing, only app admins/testers can connect.",
  },
  {
    id: "x",
    name: "X",
    comingSoon: true,
    color: "#000000",
    logo: "/platforms/x.png",
    apiNote:
      "Coming soon. X posting is not connected yet — it needs an X developer app and prepaid API credits first. X charges per post, so Pro posting will use credits (5 per post, 150 free every 30 days) and you are only charged when a post actually goes out."
  },
  {
    id: "snapchat",
    name: "Snapchat",
    comingSoon: true,
    color: "#fffc00",
    logo: "/platforms/snapchat.svg",
    apiNote:
      "Coming soon. Snapchat posting is not connected yet and cannot be selected. It will be included in Pro at launch."
  },
];

export function platformInfo(id: PlatformId): PlatformInfo {
  const found = PLATFORMS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown platform: ${id}`);
  return found;
}
