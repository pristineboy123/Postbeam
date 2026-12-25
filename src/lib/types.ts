
export type PlatformId =
  | "youtube"
  | "tiktok"
  | "instagram"
  | "facebook"
  | "x"
  | "linkedin";

export type PostStatus = "draft" | "scheduled" | "posted" | "publishing" | "failed";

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
  publishResults?: Record<string, { ok: boolean; url?: string; error?: string; note?: string; at: string }>;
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

export function platformInfo(id: PlatformId): PlatformInfo {
  const found = PLATFORMS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown platform: ${id}`);
  return found;
}
