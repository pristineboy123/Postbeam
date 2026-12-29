"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { PLATFORMS } from "@/lib/types";
import PlatformIcon from "@/components/PlatformIcon";
import TikTokPostOptionsPanel, { EMPTY_TIKTOK_OPTIONS } from "@/components/TikTokPostOptions";
import { validateTikTokOptions, type TikTokPostOptions } from "@/lib/tiktokOptions";
import { isHashLikeName } from "@/lib/suggest";
import { planIncludes, planInfo, planNeededFor } from "@/lib/plan";
import { usePlan } from "@/lib/usePlan";
import {
  DEFAULT_CONNECTIONS,
  loadConnections,
  saveConnection,
  type Connections,
} from "@/lib/connections";
import {
  isVideoFile,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
  useVideoDrop,
  VIDEO_ACCEPT,
} from "@/lib/useVideoDrop";

interface YouTubeChannel {
  id: string;
  title: string;
  handle: string | null;
  thumbnailUrl: string | null;
  subscriberCount: number | string | null;
  videoCount: number | string | null;
  viewCount: number | string | null;
}

interface YouTubeStatus {
  configured: boolean;
  connected: boolean;
  missing?: string[];
  redirectUri?: string;
  connectedAt?: string | null;
  channel?: YouTubeChannel | null;
  reconnectRequired?: boolean;
  message?: string;
  platforms?: { facebook: boolean; instagram: boolean };
}

interface MetaStatus {
  configured: boolean;
  connected: boolean;
  missing?: string[];
  redirectUri?: string;
  connectedAt?: string | null;
  user?: { id: string; name: string; pictureUrl: string | null } | null;
  pages?: Array<{
    id: string; name: string; pictureUrl: string | null;
    instagram: { id: string; username: string | null; pictureUrl: string | null } | null;
  }>;
  instagram?: { id: string; username: string | null; pictureUrl: string | null } | null;
  reconnectRequired?: boolean;
  message?: string;
  hasPage?: boolean;
  needsPage?: boolean;
  selectedPageId?: string | null;
  selectedPage?: { id: string; name: string; pictureUrl: string | null } | null;
  needsPageSelection?: boolean;
  platforms?: { facebook: boolean; instagram: boolean };
}

interface InstagramStatus {
  configured: boolean;
  connected: boolean;
  missing?: string[];
  redirectUri?: string;
  connectedAt?: string | null;
  user?: { id: string; username: string | null; name: string | null; accountType: string | null; profilePictureUrl: string | null } | null;
  instagram?: { id: string; username: string | null; pictureUrl: string | null } | null;
  reconnectRequired?: boolean;
  message?: string;
}

interface LinkedInStatus {
  configured: boolean;
  connected: boolean;
  missing?: string[];
  redirectUri?: string;
  connectedAt?: string | null;
  user?: { sub: string; name: string; pictureUrl: string | null } | null;
  accessTokenExpiresAt?: number;
  expiringSoon?: boolean;
  reconnectRequired?: boolean;
  message?: string;
}

interface TikTokStatus {
  configured: boolean;
  connected: boolean;
  missing?: string[];
  redirectUri?: string;
  connectedAt?: string | null;
  user?: {
    openId: string; displayName: string; avatarUrl: string | null;
    followerCount: number | null; videoCount: number | null;
  } | null;
  reconnectRequired?: boolean;
  message?: string;
}

type BannerKind = "success" | "info" | "error";
interface Banner {
  kind: BannerKind;
  text: string;
}

function platformBanners(name: string, consoleName: string): Record<string, Banner> {
  return {
    connected: { kind: "success", text: `🎉 ${name} connected! Your account is linked to Postbeam below.` },
    cancelled: { kind: "info", text: `${name} sign-in was cancelled — nothing was connected. You can try again whenever you're ready.` },
    "not-configured": { kind: "error", text: `${name} isn't configured on the server yet. Add the keys to .env.local (names on the card below), restart the app, then connect.` },
    "invalid-state": { kind: "error", text: `That ${name} sign-in link expired or didn't match. Please click Connect and try again.` },
    error: { kind: "error", text: `Something went wrong connecting ${name}. Please try again — if it keeps failing, check the redirect URI in ${consoleName} matches the one on the card below.` },
  };
}

const CALLBACK_BANNERS: Record<string, Banner> = {
  connected: {
    kind: "success",
    text: "🎉 YouTube connected! Your channel is linked to Postbeam below.",
  },
  cancelled: {
    kind: "info",
    text: "YouTube sign-in was cancelled — nothing was connected. You can try again whenever you're ready.",
  },
  "not-configured": {
    kind: "error",
    text: "YouTube isn't configured on the server yet. Add the two keys to .env.local (names below), restart the app, then connect.",
  },
  "invalid-state": {
    kind: "error",
    text: "That YouTube sign-in link expired or didn't match. Please click Connect YouTube and try again.",
  },
  error: {
    kind: "error",
    text: "Something went wrong connecting YouTube. Please try again — if it keeps failing, check the redirect URI in Google Cloud matches the one below.",
  },
};

function formatCount(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  return new Intl.NumberFormat("en", { notation: "compact" }).format(n);
}

const inputClass =
  "w-full rounded-xl border border-zinc-900/10 bg-white/60 px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-red-600/50 focus:ring-2 focus:ring-red-600/20 dark:border-white/10 dark:bg-white/[0.04] dark:text-white";
const labelClass =
  "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";

export default function AccountsPage() {
  const planId = usePlan();
  const plan = planInfo(planId);
  const [connections, setConnections] =
    useState<Connections>(DEFAULT_CONNECTIONS);

  const [ytStatus, setYtStatus] = useState<YouTubeStatus | null>(null);
  const [ytChecking, setYtChecking] = useState(true);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [metaStatus, setMetaStatus] = useState<MetaStatus | null>(null);
  const [metaChecking, setMetaChecking] = useState(true);
  const [metaDisconnecting, setMetaDisconnecting] = useState(false);
  const [igStatus, setIgStatus] = useState<InstagramStatus | null>(null);
  const [igChecking, setIgChecking] = useState(true);
  const [igDisconnecting, setIgDisconnecting] = useState(false);
  const [tiktokStatus, setTiktokStatus] = useState<TikTokStatus | null>(null);
  const [tiktokChecking, setTiktokChecking] = useState(true);
  const [tiktokDisconnecting, setTiktokDisconnecting] = useState(false);
  const [linkedinStatus, setLinkedinStatus] = useState<LinkedInStatus | null>(null);
  const [linkedinChecking, setLinkedinChecking] = useState(true);
  const [linkedinDisconnecting, setLinkedinDisconnecting] = useState(false);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadTags, setUploadTags] = useState("");
  const [uploadPrivacy, setUploadPrivacy] = useState<
    "private" | "unlisted" | "public"
  >("private");
  const [uploadFormat, setUploadFormat] = useState<"shorts" | "long">("shorts");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<{
    url: string;
    privacyStatus?: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadPreviewUrl = useMemo(
    () => (uploadFile ? URL.createObjectURL(uploadFile) : null),
    [uploadFile],
  );
  useEffect(
    () => () => {
      if (uploadPreviewUrl) URL.revokeObjectURL(uploadPreviewUrl);
    },
    [uploadPreviewUrl],
  );

  const refreshYouTubeStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/youtube/status", {
        cache: "no-store",
      });
      const data = (await res.json()) as YouTubeStatus;
      setYtStatus(data);
      setConnections(
        saveConnection("youtube", {
          connected: data.connected === true,
          handle: data.channel?.handle ?? data.channel?.title ?? null,
          connectedAt: data.connectedAt ?? null,
        }),
      );
    } catch {
      setYtStatus({
        configured: false,
        connected: false,
        message:
          "Couldn't reach the YouTube connection service. Is the app server running?",
      });
    } finally {
      setYtChecking(false);
    }
  }, []);

  const refreshMetaStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/meta/status", { cache: "no-store" });
      const data = (await res.json()) as MetaStatus;
      setMetaStatus(data);
      const page = data.selectedPage ?? data.pages?.find((pg) => pg.id === data.selectedPageId) ?? null;
      setConnections(
        saveConnection("facebook", {
          connected: data.connected === true && data.platforms?.facebook !== false,
          handle: page?.name ?? data.user?.name ?? null,
          connectedAt: data.connectedAt ?? null,
        }),
      );
    } catch {
      setMetaStatus({ configured: false, connected: false, message: "Couldn't reach the Meta connection service. Is the app server running?" });
    } finally {
      setMetaChecking(false);
    }
  }, []);

  const refreshInstagramStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/instagram/status", { cache: "no-store" });
      const data = (await res.json()) as InstagramStatus;
      setIgStatus(data);
      setConnections(
        saveConnection("instagram", {
          connected: data.connected === true,
          handle: data.instagram?.username ? `@${data.instagram.username}` : data.user?.name ?? null,
          connectedAt: data.connectedAt ?? null,
        }),
      );
    } catch {
      setIgStatus({ configured: false, connected: false, message: "Couldn't reach the Instagram connection service. Is the app server running?" });
    } finally {
      setIgChecking(false);
    }
  }, []);

  const refreshTikTokStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/tiktok/status", { cache: "no-store" });
      const data = (await res.json()) as TikTokStatus;
      setTiktokStatus(data);
      setConnections(
        saveConnection("tiktok", {
          connected: data.connected === true,
          handle: data.user?.displayName ?? null,
          connectedAt: data.connectedAt ?? null,
        }),
      );
    } catch {
      setTiktokStatus({ configured: false, connected: false, message: "Couldn't reach the TikTok connection service. Is the app server running?" });
    } finally {
      setTiktokChecking(false);
    }
  }, []);

  const refreshLinkedInStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/linkedin/status", { cache: "no-store" });
      const data = (await res.json()) as LinkedInStatus;
      setLinkedinStatus(data);
      setConnections(
        saveConnection("linkedin", {
          connected: data.connected === true,
          handle: data.user?.name ?? null,
          connectedAt: data.connectedAt ?? null,
        }),
      );
    } catch {
      setLinkedinStatus({ configured: false, connected: false, message: "Couldn't reach the LinkedIn connection service. Is the app server running?" });
    } finally {
      setLinkedinChecking(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is browser-only
    setConnections(loadConnections());

    const params = new URLSearchParams(window.location.search);
    const bannerSets: Array<[string, Record<string, Banner>]> = [
      ["youtube", CALLBACK_BANNERS],
      ["meta", platformBanners("Facebook", "the Meta developer console")],
      ["instagram", platformBanners("Instagram", "the Meta developer console (Instagram Unified Login settings)")],
      ["tiktok", platformBanners("TikTok", "the TikTok developer console")],
      ["linkedin", platformBanners("LinkedIn", "the LinkedIn developer console")],
    ];
    for (const [key, banners] of bannerSets) {
      const result = params.get(key);
      if (result && banners[result]) {
        const detail = params.get("detail");
        setBanner(detail && result === "error"
          ? { kind: "error", text: detail }
          : banners[result]);
        params.delete(key);
        params.delete("detail");
      }
    }
    const query = params.toString();
    window.history.replaceState(
      null, "",
      window.location.pathname + (query ? `?${query}` : ""),
    );

    void refreshYouTubeStatus();
    void refreshMetaStatus();
    void refreshInstagramStatus();
    void refreshTikTokStatus();
    void refreshLinkedInStatus();
  }, [refreshYouTubeStatus, refreshMetaStatus, refreshInstagramStatus, refreshTikTokStatus, refreshLinkedInStatus]);

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      const res = await fetch("/api/auth/youtube/disconnect", {
        method: "POST",
      });
      if (!res.ok) throw new Error("disconnect failed");
      setUploadResult(null);
      setBanner({
        kind: "info",
        text: "YouTube disconnected. Postbeam can no longer post to your channel until you reconnect.",
      });
      await refreshYouTubeStatus();
    } catch {
      setBanner({
        kind: "error",
        text: "Couldn't disconnect YouTube just now. Please try again.",
      });
    } finally {
      setDisconnecting(false);
    }
  }

  async function handleMetaDisconnect(platform: "facebook" | "instagram") {
    if (platform === "instagram") {
      setIgDisconnecting(true);
      try {
        const res = await fetch("/api/auth/instagram/disconnect", { method: "POST" });
        if (!res.ok) throw new Error("disconnect failed");
        setBanner({ kind: "info", text: "Instagram disconnected. Postbeam can no longer post there until you reconnect." });
        await refreshInstagramStatus();
      } catch {
        setBanner({ kind: "error", text: "Couldn't disconnect just now. Please try again." });
      } finally {
        setIgDisconnecting(false);
      }
      return;
    }
    setMetaDisconnecting(true);
    try {
      const res = await fetch(`/api/auth/meta/disconnect?platform=${platform}`, { method: "POST" });
      if (!res.ok) throw new Error("disconnect failed");
      setBanner({ kind: "info", text: `${platform === "facebook" ? "Facebook" : "Instagram"} disconnected. Postbeam can no longer post there until you reconnect.` });
      await refreshMetaStatus();
    } catch {
      setBanner({ kind: "error", text: "Couldn't disconnect just now. Please try again." });
    } finally {
      setMetaDisconnecting(false);
    }
  }

  async function handleTikTokDisconnect() {
    setTiktokDisconnecting(true);
    try {
      const res = await fetch("/api/auth/tiktok/disconnect", { method: "POST" });
      if (!res.ok) throw new Error("disconnect failed");
      setBanner({ kind: "info", text: "TikTok disconnected. Postbeam can no longer post to your TikTok until you reconnect." });
      await refreshTikTokStatus();
    } catch {
      setBanner({ kind: "error", text: "Couldn't disconnect TikTok just now. Please try again." });
    } finally {
      setTiktokDisconnecting(false);
    }
  }

  async function handleLinkedInDisconnect() {
    setLinkedinDisconnecting(true);
    try {
      const res = await fetch("/api/auth/linkedin/disconnect", { method: "POST" });
      if (!res.ok) throw new Error("disconnect failed");
      setBanner({ kind: "info", text: "LinkedIn disconnected. Postbeam can no longer post to your profile until you reconnect." });
      await refreshLinkedInStatus();
    } catch {
      setBanner({ kind: "error", text: "Couldn't disconnect LinkedIn just now. Please try again." });
    } finally {
      setLinkedinDisconnecting(false);
    }
  }

  function handleUploadFile(file: File | null) {
    if (!file) {
      setUploadFile(null);
      return;
    }
    if (!isVideoFile(file)) {
      setUploadError("That file is not a video — drop an MP4 or MOV instead.");
      return;
    }
    if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setUploadError(
        `That file is over the ${MAX_VIDEO_UPLOAD_LABEL} upload limit. Pick a smaller video.`,
      );
      return;
    }
    setUploadFile(file);
    setUploadError(null);
    setUploadResult(null);
    if (!uploadTitle.trim()) {
      setUploadTitle(
        file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
      );
    }
  }

  async function handleTestUpload(event: React.FormEvent) {
    event.preventDefault();
    setUploadError(null);
    setUploadResult(null);

    if (!uploadFile) {
      setUploadError("Choose a video file first.");
      return;
    }
    if (uploadFile.size > MAX_VIDEO_UPLOAD_BYTES) {
      setUploadError(
        `That file is over the ${MAX_VIDEO_UPLOAD_LABEL} upload limit. Pick a smaller video.`,
      );
      return;
    }
    if (!uploadTitle.trim()) {
      setUploadError("Give the video a title first.");
      return;
    }

    const file = uploadFile;
    setUploading(true);
    setUploadProgress(0);

    type ChunkResponse = {
      complete?: boolean;
      receivedBytes?: number;
      video?: { id: string; url: string; privacyStatus?: string };
      error?: string;
    };

    const sendChunk = (offset: number, chunk: Blob) =>
      new Promise<ChunkResponse>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", `/api/youtube/upload/chunk?offset=${offset}`);
        xhr.setRequestHeader(
          "Content-Type",
          file.type || "application/octet-stream",
        );
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const sent = Math.min(file.size, offset + e.loaded);
            setUploadProgress((prev) => Math.max(prev ?? 0, Math.round((sent / file.size) * 100)));
          }
        };
        xhr.onload = () => {
          let data: ChunkResponse = {};
          try {
            data = JSON.parse(xhr.responseText) as ChunkResponse;
          } catch {
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data);
          } else {
            reject(
              new Error(
                data.error ??
                  `Upload failed (server said ${xhr.status}). Please try again.`,
              ),
            );
          }
        };
        xhr.onerror = () =>
          reject(new Error("network-drop"));
        xhr.send(chunk);
      });

    const checkStatus = async (): Promise<ChunkResponse | null> => {
      try {
        const res = await fetch("/api/youtube/upload/status", {
          method: "POST",
        });
        if (!res.ok) return null;
        return (await res.json()) as ChunkResponse;
      } catch {
        return null;
      }
    };

    try {
      const initRes = await fetch("/api/youtube/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileSize: file.size,
          fileType: file.type || "video/*",
          title:
            uploadFormat === "shorts" && !/#shorts/i.test(uploadTitle)
              ? `${uploadTitle.trim()} #Shorts`
              : uploadTitle.trim(),
          description:
            uploadFormat === "shorts" && !/#shorts/i.test(uploadDescription)
              ? `${uploadDescription}\n\n#Shorts`.trim()
              : uploadDescription,
          tags: uploadTags,
          privacyStatus: uploadPrivacy,
        }),
      });
      const init = (await initRes.json().catch(() => ({}))) as {
        started?: boolean;
        chunkBytes?: number;
        error?: string;
      };
      if (!initRes.ok || !init.started) {
        throw new Error(
          init.error ?? "The upload could not start. Please try again.",
        );
      }
      const chunkBytes = init.chunkBytes || 4 * 1024 * 1024;

      let offset = 0;
      let failures = 0;
      while (offset < file.size) {
        const remaining = file.size - offset;
        const chunk = file.slice(offset, offset + chunkBytes);
        try {
          const result = await sendChunk(offset, chunk);
          failures = 0;
          if (result.complete && result.video?.url) {
            setUploadProgress(100);
            setUploadResult({
              url: result.video.url,
              privacyStatus: result.video.privacyStatus,
            });
            setUploadFile(null);
            if (fileInputRef.current) fileInputRef.current.value = "";
            return;
          }
          const received =
            typeof result.receivedBytes === "number"
              ? result.receivedBytes
              : offset + chunk.size;
          offset = Math.max(offset + 1, Math.min(received, file.size));
          setUploadProgress(Math.round((offset / file.size) * 100));
        } catch (error) {
          failures += 1;
          if (failures > 3) throw error;
          await new Promise((resolve) =>
            setTimeout(resolve, failures * 1500),
          );
          const status = await checkStatus();
          if (status?.complete && status.video?.url) {
            setUploadProgress(100);
            setUploadResult({
              url: status.video.url,
              privacyStatus: status.video.privacyStatus,
            });
            setUploadFile(null);
            if (fileInputRef.current) fileInputRef.current.value = "";
            return;
          }
          if (typeof status?.receivedBytes === "number") {
            offset = Math.min(status.receivedBytes, file.size);
            setUploadProgress(Math.round((offset / file.size) * 100));
          }
        }
      }
      throw new Error(
        "The upload did not finish. Please try again — big files need a steady connection.",
      );
    } catch (error) {
      setUploadError(
        error instanceof Error && error.message !== "network-drop"
          ? error.message
          : "Upload failed — the connection dropped. Check your internet and try again.",
      );
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  const ytConnected = ytStatus?.connected === true;
  const ytChannel = ytStatus?.channel ?? null;
  const metaConnected = metaStatus?.connected === true;
  const tiktokConnected = tiktokStatus?.connected === true;
  const linkedinConnected = linkedinStatus?.connected === true;

  return (
    <div>
      <PageHeader
        title="Accounts"
        subtitle="Connect the platforms you want to post to."
      />

      {banner && (
        <div
          role="status"
          className={`mb-6 flex items-start justify-between gap-3 rounded-2xl border p-4 text-sm leading-relaxed ${
            banner.kind === "success"
              ? "border-emerald-400/30 bg-emerald-400/[0.08] text-emerald-800 dark:text-emerald-200"
              : banner.kind === "error"
                ? "border-red-500/30 bg-red-500/[0.07] text-red-800 dark:text-red-200"
                : "border-amber-400/30 bg-amber-400/[0.08] text-amber-800 dark:text-amber-200"
          }`}
        >
          <p>{banner.text}</p>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss"
            className="shrink-0 rounded-lg px-2 py-0.5 font-semibold opacity-70 transition hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      <div className="mb-8 rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.05] p-5">
        <h2 className="font-medium text-emerald-800 dark:text-emerald-200">
          YouTube, Facebook, Instagram, TikTok and LinkedIn connect for real
        </h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          Click <strong>Connect</strong> on a card below and approve access
          on the platform&apos;s own sign-in page — Postbeam never sees your
          password. <strong>Facebook and Instagram connect
          separately</strong>: Facebook uses Facebook Login for your Page, Instagram uses
          Meta Unified Login — connect either one alone. Honest limit: until
          Meta App Review and TikTok&apos;s audit approve Postbeam, only
          app admins/testers can connect those, and TikTok posts made
          through the API may stay private. LinkedIn posts to your
          personal profile and is included in Pro. X is coming soon and
          will be included in Pro at launch.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {PLATFORMS.map((platform) => {
          const isYouTube = platform.id === "youtube";
          const isMeta = platform.id === "facebook" || platform.id === "instagram";
          const isTikTok = platform.id === "tiktok";
          const isLinkedIn = platform.id === "linkedin";
          const checking = isYouTube ? ytChecking : platform.id === "instagram" ? igChecking : isMeta ? metaChecking : isTikTok ? tiktokChecking : isLinkedIn ? linkedinChecking : false;
          const connected = isYouTube
            ? ytConnected
            : platform.id === "facebook"
              ? metaConnected && metaStatus?.platforms?.facebook !== false
              : platform.id === "instagram"
                ? igStatus?.connected === true
                : isTikTok
                  ? tiktokConnected
                  : isLinkedIn
                    ? linkedinConnected
                    : connections[platform.id].connected;
          const connectedLabel =
            isYouTube && ytChannel?.handle
              ? ytChannel.handle
              : platform.id === "facebook" && (metaStatus?.selectedPage || metaStatus?.user)
                ? metaStatus.selectedPage?.name ? `${metaStatus.selectedPage.name} · Page automatic` : (metaStatus.needsPageSelection ? "Choose a Page or profile" : `${metaStatus.user?.name} · Profile manual share`)
                : platform.id === "instagram" && igStatus?.instagram?.username
                  ? `@${igStatus.instagram.username}`
                  : isTikTok && tiktokStatus?.user?.displayName
                    ? tiktokStatus.user.displayName
                    : isLinkedIn && linkedinStatus?.user?.name
                      ? linkedinStatus.user.name
                      : connections[platform.id].handle;
          return (
            <section
              key={platform.id}
              className={`rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5 ${platform.comingSoon ? "opacity-75" : ""} ${isYouTube && ytConnected ? "md:col-span-2" : ""}`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <PlatformIcon id={platform.id} size={40} />
                  <h2 className="font-semibold text-zinc-900 dark:text-white">{platform.name}</h2>
                </div>
                {platform.comingSoon ? (
                  <span className="inline-flex rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    Coming soon
                  </span>
                ) : !planIncludes(planId, platform.id) ? (
                  <span className="inline-flex rounded-full border border-red-600/40 bg-red-600/10 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-300">
                    🔒 {connected ? "Connected · locked" : `Locked on ${plan.name}`}
                  </span>
                ) : checking ? (
                  <span className="inline-flex rounded-full border border-zinc-400/20 bg-zinc-400/10 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Checking…
                  </span>
                ) : connected ? (
                  <span className="inline-flex rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    ✓ Connected
                    {connectedLabel ? ` · ${connectedLabel}` : ""}
                  </span>
                ) : (
                  <span className="inline-flex rounded-full border border-zinc-400/20 bg-zinc-400/10 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Not connected
                  </span>
                )}
              </div>

              <div className="mt-3">
                {platform.comingSoon ? (
                  <span className="inline-flex rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                    Coming soon — included in Pro at launch
                  </span>
                ) : planIncludes(planId, platform.id) ? (
                  <span className="inline-flex rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    ✓ Included in your {plan.name} plan
                  </span>
                ) : (
                  <Link
                    href="/billing"
                    title="View plans"
                    className="inline-flex rounded-full border border-red-600/40 bg-red-600/10 px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:scale-105 hover:bg-red-600/20 dark:text-red-300"
                  >
                    🔒 {planNeededFor(platform.id).name} plan ↗
                  </Link>
                )}
              </div>

              <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {platform.apiNote}
              </p>

              {!platform.comingSoon && !planIncludes(planId, platform.id) ? (
                <LockedPlanBody platformName={platform.name} planName={plan.name} neededName={planNeededFor(platform.id).name} connected={connected} />
              ) : isYouTube ? (
                <YouTubeCardBody
                  status={ytStatus}
                  checking={ytChecking}
                  disconnecting={disconnecting}
                  onDisconnect={handleDisconnect}
                  upload={{
                    file: uploadFile,
                    setFile: handleUploadFile,
                    setError: setUploadError,
                    title: uploadTitle,
                    setTitle: setUploadTitle,
                    description: uploadDescription,
                    setDescription: setUploadDescription,
                    tags: uploadTags,
                    setTags: setUploadTags,
                    privacy: uploadPrivacy,
                    setPrivacy: setUploadPrivacy,
                    format: uploadFormat,
                    setFormat: setUploadFormat,
                    uploading,
                    progress: uploadProgress,
                    previewUrl: uploadPreviewUrl,
                    error: uploadError,
                    result: uploadResult,
                    onSubmit: handleTestUpload,
                  }}
                  fileInputRef={fileInputRef}
                />
              ) : isMeta ? (
                <MetaCardBody
                  platformId={platform.id as "facebook" | "instagram"}
                  status={metaStatus}
                  igStatus={igStatus}
                  checking={platform.id === "instagram" ? igChecking : metaChecking}
                  disconnecting={platform.id === "instagram" ? igDisconnecting : metaDisconnecting}
                  onDisconnect={() => void handleMetaDisconnect(platform.id as "facebook" | "instagram")}
                  onPageSelected={() => void refreshMetaStatus()}
                />
              ) : isLinkedIn ? (
                <LinkedInCardBody
                  status={linkedinStatus}
                  checking={linkedinChecking}
                  disconnecting={linkedinDisconnecting}
                  onDisconnect={handleLinkedInDisconnect}
                />
              ) : isTikTok ? (
                <TikTokCardBody
                  status={tiktokStatus}
                  checking={tiktokChecking}
                  disconnecting={tiktokDisconnecting}
                  onDisconnect={handleTikTokDisconnect}
                />
              ) : (
                <button
                  type="button"
                  disabled
                  title={`${platform.name} is coming soon`}
                  className="mt-4 cursor-not-allowed rounded-xl border border-zinc-900/10 dark:border-white/10 px-5 py-2.5 text-sm font-medium text-zinc-500"
                >
                  Coming soon
                </button>
              )}
            </section>
          );
        })}
      </div>

      <section className="mt-8 rounded-2xl border border-zinc-900/10 dark:border-white/10 bg-zinc-900/[0.03] dark:bg-white/[0.03] p-5">
        <h2 className="font-medium text-zinc-900 dark:text-white">The connection order</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          <li>
            <strong className="text-zinc-800 dark:text-zinc-200">YouTube — live now.</strong>{" "}
            Google Cloud project + YouTube Data API + OAuth sign-in, working
            above. Connect your channel and publish straight from Postbeam.
          </li>
          <li>
            <strong className="text-zinc-800 dark:text-zinc-200">Facebook and Instagram — connect above, separately.</strong>{" "}
            Facebook uses Facebook Login (your Page); Instagram uses
            Meta Unified Login (no Facebook Page needed). Until Meta App
            Review approves publishing, only app admins/testers can
            connect. Instagram must be a professional (Business or
            Creator) account.
          </li>
          <li>
            <strong className="text-zinc-800 dark:text-zinc-200">TikTok — connect above.</strong>{" "}
            Until TikTok audits Postbeam&apos;s Content Posting API access,
            only app admins/testers can connect and API posts may stay
            private.
          </li>
          <li>
            <strong className="text-zinc-800 dark:text-zinc-200">LinkedIn — connect above (Pro).</strong>{" "}
            Posts go to your personal profile. Company Page posting needs
            separate LinkedIn approval and is not included. LinkedIn
            access lasts about 60 days, then you reconnect.
          </li>
          <li>
            <strong className="text-zinc-800 dark:text-zinc-200">X (coming soon)</strong> — paused
            while we work out API costs: X charges per post (more for
            posts with links), so we want pricing to stay fair before
            switching it on. Included in Pro at launch.
          </li>
        </ol>
      </section>
    </div>
  );
}

interface UploadFormState {
  file: File | null;
  setFile: (file: File | null) => void;
  setError: (error: string | null) => void;
  title: string;
  setTitle: (value: string) => void;
  description: string;
  setDescription: (value: string) => void;
  tags: string;
  setTags: (value: string) => void;
  privacy: "private" | "unlisted" | "public";
  setPrivacy: (value: "private" | "unlisted" | "public") => void;
  format: "shorts" | "long";
  setFormat: (value: "shorts" | "long") => void;
  uploading: boolean;
  progress: number | null;
  previewUrl: string | null;
  error: string | null;
  result: { url: string; privacyStatus?: string } | null;
  onSubmit: (event: React.FormEvent) => void;
}

function YouTubeCardBody({
  status,
  checking,
  disconnecting,
  onDisconnect,
  upload,
  fileInputRef,
}: {
  status: YouTubeStatus | null;
  checking: boolean;
  disconnecting: boolean;
  onDisconnect: () => void;
  upload: UploadFormState;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { isDragging, dropHandlers } = useVideoDrop({
    disabled: upload.uploading,
    onFiles: (files) => {
      upload.setFile(files[0]);
      if (files.length > 1) {
        upload.setError("Only the first video was used — the test takes one video.");
      }
    },
    onInvalid: () =>
      upload.setError("That file is not a video — drop an MP4 or MOV instead."),
  });

  if (checking || !status) {
    return (
      <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">
        Checking your YouTube connection…
      </p>
    );
  }

  if (!status.configured) {
    return (
      <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-4">
        <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-200">
          One setup step left (owner only)
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          Postbeam can&apos;t start Google sign-in until the server has its
          YouTube keys. In the project folder, create a file named{" "}
          <code className="rounded bg-zinc-900/10 px-1.5 py-0.5 font-mono text-xs dark:bg-white/10">
            .env.local
          </code>{" "}
          with these two lines (your own values after the{" "}
          <code className="font-mono text-xs">=</code>):
        </p>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-100">
          {`YOUTUBE_CLIENT_ID=your-client-id
YOUTUBE_CLIENT_SECRET=your-new-secret`}
        </pre>
        {status.missing && status.missing.length > 0 && (
          <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
            Still missing:{" "}
            {status.missing.map((name) => (
              <code
                key={name}
                className="mr-1 rounded bg-zinc-900/10 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/10"
              >
                {name}
              </code>
            ))}
          </p>
        )}
        {status.redirectUri && (
          <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            In Google Cloud, your OAuth client&apos;s authorised redirect URI
            must be exactly:{" "}
            <code className="break-all rounded bg-zinc-900/10 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/10">
              {status.redirectUri}
            </code>
          </p>
        )}
        <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          🔒 Never paste the secret into chat, a screenshot, or GitHub — it
          belongs only in <code className="font-mono">.env.local</code> on
          your computer. Then restart the app (<code className="font-mono">npm run dev</code>)
          and refresh this page.
        </p>
        {status.message && (
          <p className="mt-2 text-xs text-zinc-500">{status.message}</p>
        )}
      </div>
    );
  }

  const channel = status.channel ?? null;

  return (
    <div className="mt-4">
      {status.reconnectRequired && (
        <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
          ⚠️ Your YouTube access expired or was revoked
          {status.message ? ` — ${status.message}` : ""}. Click{" "}
          <strong>Reconnect YouTube</strong> below to sign in again.
        </div>
      )}

      {status.connected && channel ? (
        <>
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4">
            {channel.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- channel avatar from Google
              <img
                src={channel.thumbnailUrl}
                alt={`${channel.title} channel picture`}
                width={56}
                height={56}
                className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-emerald-400/40"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-red-600/15 text-xl font-bold text-red-600 dark:text-red-400">
                {channel.title.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold text-zinc-900 dark:text-white">
                {channel.title}
              </p>
              {channel.handle && (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {channel.handle}
                </p>
              )}
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                {formatCount(channel.subscriberCount)} subscribers ·{" "}
                {formatCount(channel.videoCount)} videos ·{" "}
                {formatCount(channel.viewCount)} views
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href="/api/auth/youtube/start"
              className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/[0.05] dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/[0.06]"
            >
              Reconnect YouTube
            </a>
            <button
              type="button"
              onClick={onDisconnect}
              disabled={disconnecting}
              className="rounded-xl border border-red-600/40 bg-red-600/10 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-red-300"
            >
              {disconnecting ? "Disconnecting…" : "Disconnect"}
            </button>
          </div>

          <p className="mt-3 text-xs text-zinc-500">
            📊 Beam will learn your best posting times from this channel
            automatically — the analytics reading system is already installed.
          </p>

          <form
            onSubmit={upload.onSubmit}
            className="mt-6 rounded-xl border border-zinc-900/10 p-4 dark:border-white/10"
          >
            <h3 className="font-semibold text-zinc-900 dark:text-white">
              ▶️ Upload to YouTube
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Send one video straight to{" "}
              {channel.handle ?? channel.title}. It defaults to{" "}
              <strong>private</strong>, so nobody sees it but you.
            </p>
            <p className="mt-2 rounded-lg bg-amber-400/[0.08] px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
              ⚠️ Heads-up: until Google audits Postbeam, YouTube may keep
              API-uploaded videos <strong>private</strong> even if you pick
              public here. Uploads are limited to{" "}
              <strong>{MAX_VIDEO_UPLOAD_LABEL}</strong> per video and
              stream in chunks, so big files do not crash the app.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <span className={labelClass}>
                  Video file (max {MAX_VIDEO_UPLOAD_LABEL})
                </span>
                <input
                  id="yt-test-file"
                  ref={fileInputRef}
                  type="file"
                  accept={VIDEO_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    upload.setFile(e.target.files?.[0] ?? null);
                    e.target.value = ""; 
                  }}
                />
                <button
                  type="button"
                  {...dropHandlers}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={upload.uploading}
                  aria-label="Upload video — drag and drop, or click to browse"
                  className={`flex w-full flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    isDragging
                      ? "border-red-400 bg-red-500/15 ring-4 ring-red-500/15"
                      : "border-zinc-900/20 hover:border-red-500/50 hover:bg-red-500/5 dark:border-white/20"
                  }`}
                >
                  <span
                    className={`text-2xl transition-transform ${isDragging ? "scale-125" : ""}`}
                    aria-hidden
                  >
                    ⬆
                  </span>
                  <span className="mt-1.5 text-sm font-medium text-zinc-900 dark:text-white">
                    {isDragging
                      ? "Drop your video here"
                      : upload.file
                        ? "Drag a different video here"
                        : "Drag & drop your video here"}
                  </span>
                  <span className="mt-0.5 text-xs text-zinc-500">
                    {isDragging
                      ? "Let go to load your video"
                      : `or click to browse — MP4 or MOV, up to ${MAX_VIDEO_UPLOAD_LABEL}`}
                  </span>
                </button>
                {upload.file && (
                  <div className="relative mt-3 overflow-hidden rounded-xl border border-zinc-900/10 bg-black dark:border-white/10">
                    <video
                      key={upload.file.name + upload.file.size}
                      src={upload.previewUrl ?? undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-h-72 w-full"
                    />
                    <button
                      type="button"
                      aria-label="Remove video"
                      title="Remove video"
                      disabled={upload.uploading}
                      onClick={() => upload.setFile(null)}
                      className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-lg leading-none text-white transition hover:bg-red-600 disabled:opacity-50"
                    >
                      ✕
                    </button>
                    <p className="px-3 py-2 text-xs text-zinc-400">
                      {upload.file.name} ·{" "}
                      {upload.file.size >= 1024 * 1024 * 1024
                        ? `${(upload.file.size / (1024 * 1024 * 1024)).toFixed(2)} GB`
                        : `${(upload.file.size / (1024 * 1024)).toFixed(1)} MB`}
                    </p>
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="yt-test-title" className={labelClass}>
                  Title
                </label>
                <input
                  id="yt-test-title"
                  type="text"
                  value={upload.title}
                  onChange={(e) => upload.setTitle(e.target.value)}
                  placeholder="Your video title"
                  maxLength={100}
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="yt-test-description" className={labelClass}>
                  Description
                </label>
                <textarea
                  id="yt-test-description"
                  value={upload.description}
                  onChange={(e) => upload.setDescription(e.target.value)}
                  placeholder="What is this video about?"
                  rows={3}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="yt-test-tags" className={labelClass}>
                  Tags (comma separated)
                </label>
                <input
                  id="yt-test-tags"
                  type="text"
                  value={upload.tags}
                  onChange={(e) => upload.setTags(e.target.value)}
                  placeholder="shorts, animation, storytime"
                  className={inputClass}
                />
              </div>

              <div>
                <span className={labelClass}>Format</span>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Video format">
                  {(
                    [
                      ["shorts", "📱 Shorts"],
                      ["long", "🎬 Long-form"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={upload.format === value}
                      onClick={() => upload.setFormat(value)}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
                        upload.format === value
                          ? "border-red-500 bg-red-500/10 text-zinc-900 dark:text-white"
                          : "border-zinc-900/15 text-zinc-500 hover:border-red-500/50 dark:border-white/15"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  {upload.format === "shorts"
                    ? "Vertical, up to 3 minutes. Postbeam adds #Shorts for you."
                    : "Regular YouTube video, any length."}
                </p>
              </div>

              <div>
                <label htmlFor="yt-test-privacy" className={labelClass}>
                  Privacy
                </label>
                <select
                  id="yt-test-privacy"
                  value={upload.privacy}
                  onChange={(e) =>
                    upload.setPrivacy(
                      e.target.value as "private" | "unlisted" | "public",
                    )
                  }
                  className={inputClass}
                >
                  <option value="private">Private (only me)</option>
                  <option value="unlisted">Unlisted (anyone with link)</option>
                  <option value="public">Public</option>
                </select>
              </div>
            </div>

            {upload.uploading && upload.progress !== null && (
              <div className="mt-4">
                <div className="h-2.5 overflow-hidden rounded-full bg-zinc-900/10 dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-red-600 transition-[width] duration-200"
                    style={{ width: `${upload.progress}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-zinc-500">
                  Uploading… {upload.progress}%
                  {upload.progress >= 100
                    ? " — now YouTube is processing it, hang on."
                    : ""}
                </p>
              </div>
            )}

            {upload.error && (
              <p
                role="alert"
                className="mt-4 rounded-lg border border-red-500/30 bg-red-500/[0.07] px-3 py-2 text-sm text-red-800 dark:text-red-200"
              >
                {upload.error}
              </p>
            )}

            {upload.result && (
              <p
                role="status"
                className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/[0.08] px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200"
              >
                🎉 Uploaded
                {upload.result.privacyStatus
                  ? ` (${upload.result.privacyStatus})`
                  : ""}
                !{" "}
                <a
                  href={upload.result.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline underline-offset-2"
                >
                  Watch on YouTube ↗
                </a>
                {upload.result.privacyStatus === "private" && (
                  <span className="mt-1 block text-xs opacity-80">
                    It is private, so YouTube only opens it when you are
                    signed in with the same Google account as this channel.
                    If YouTube asks you to sign in, switch to that account.
                  </span>
                )}
              </p>
            )}

            <button
              type="submit"
              disabled={upload.uploading}
              className="mt-4 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {upload.uploading ? "Uploading…" : "Publish to YouTube"}
            </button>
          </form>
        </>
      ) : (
        <>
          {status.message && !status.reconnectRequired && (
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
              {status.message}
            </p>
          )}
          <a
            href="/api/auth/youtube/start"
            className="mt-4 inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
          >
            {status.reconnectRequired
              ? "Reconnect YouTube"
              : "Connect YouTube"}
          </a>
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            You&apos;ll sign in on Google&apos;s own page and approve access
            to your channel — Postbeam never sees your password. 📊 Once
            connected, Beam learns your best posting times automatically.
          </p>
        </>
      )}
    </div>
  );
}

function SetupNeeded({
  name, envLines, missing, redirectUri, consoleName, message,
}: {
  name: string;
  envLines: string;
  missing?: string[];
  redirectUri?: string;
  consoleName: string;
  message?: string;
}) {
  return (
    <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-4">
      <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-200">
        One setup step left (owner only)
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
        Postbeam can&apos;t start {name} sign-in until the server has its
        keys. Add these lines to{" "}
        <code className="rounded bg-zinc-900/10 px-1.5 py-0.5 font-mono text-xs dark:bg-white/10">.env.local</code>{" "}
        locally (or your host&apos;s environment variables live), with your
        own values after the <code className="font-mono text-xs">=</code>:
      </p>
      <pre className="mt-3 overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-100">{envLines}</pre>
      {missing && missing.length > 0 && (
        <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
          Still missing:{" "}
          {missing.map((n) => (
            <code key={n} className="mr-1 rounded bg-zinc-900/10 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/10">{n}</code>
          ))}
        </p>
      )}
      {redirectUri && (
        <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          In {consoleName}, the authorised redirect URI must be exactly:{" "}
          <code className="break-all rounded bg-zinc-900/10 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/10">{redirectUri}</code>
        </p>
      )}
      <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
        🔒 Never paste the secret into chat, a screenshot, or GitHub. Then
        restart the app (<code className="font-mono">npm run dev</code>) and
        refresh this page.
      </p>
      {message && <p className="mt-2 text-xs text-zinc-500">{message}</p>}
    </div>
  );
}

function ConnectedActions({
  startHref, reconnectLabel, disconnecting, onDisconnect,
}: {
  startHref: string;
  reconnectLabel: string;
  disconnecting: boolean;
  onDisconnect: () => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-3">
      <a href={startHref} className="rounded-xl border border-zinc-900/15 px-5 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-900/[0.05] dark:border-white/15 dark:text-zinc-100 dark:hover:bg-white/[0.06]">
        {reconnectLabel}
      </a>
      <button
        type="button"
        onClick={onDisconnect}
        disabled={disconnecting}
        className="rounded-xl border border-red-600/40 bg-red-600/10 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-red-300"
      >
        {disconnecting ? "Disconnecting…" : "Disconnect"}
      </button>
    </div>
  );
}

function MetaCardBody({
  platformId, status, igStatus, checking, disconnecting, onDisconnect, onPageSelected,
}: {
  platformId: "facebook" | "instagram";
  status: MetaStatus | null;
  igStatus: InstagramStatus | null;
  checking: boolean;
  disconnecting: boolean;
  onDisconnect: () => void;
  onPageSelected: () => void;
}) {
  const [selectingPage, setSelectingPage] = useState<string | null>(null);
  const [pageSelectError, setPageSelectError] = useState<string | null>(null);
  const choosePage = async (pageId: string) => {
    setSelectingPage(pageId); setPageSelectError(null);
    try {
      const res = await fetch("/api/auth/meta/select-page", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not save that Page.");
      onPageSelected();
    } catch (e) {
      setPageSelectError(e instanceof Error ? e.message : "Could not save that Page.");
    } finally { setSelectingPage(null); }
  };
  if (platformId === "instagram") {
    if (checking || !igStatus) {
      return <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">Checking your Instagram connection…</p>;
    }
    if (!igStatus.configured) {
      return (
        <SetupNeeded
          name="Instagram"
          envLines={"META_INSTAGRAM_CONFIG_ID=your-unified-login-configuration-id"}
          missing={igStatus.missing}
          redirectUri={igStatus.redirectUri}
          consoleName="the Meta developer console (Instagram > API setup with Unified login > Create new configuration, then copy its configuration ID)"
          message={igStatus.message}
        />
      );
    }
    const ig = igStatus.instagram ?? null;
    const igConnected = igStatus.connected;
    return (
      <div className="mt-4">
        {igStatus.reconnectRequired && (
          <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
            ⚠️ Your Instagram access expired or was revoked
            {igStatus.message ? ` — ${igStatus.message}` : ""}. Click{" "}
            <strong>Reconnect</strong> below to sign in again.
          </div>
        )}
        {igConnected ? (
          <>
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4">
              {ig?.pictureUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- avatar from Instagram
                <img src={ig.pictureUrl} alt="" width={56} height={56} referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-emerald-400/40" />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-red-600/15 text-xl font-bold text-red-600 dark:text-red-400">
                  {ig?.username?.charAt(0).toUpperCase() ?? "I"}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-semibold text-zinc-900 dark:text-white">
                  {ig?.username ? `@${ig.username}` : igStatus.user?.name ?? "Instagram account"}
                </p>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Connected with Meta Unified Login — no Facebook Page needed.
                </p>
              </div>
            </div>
            <ConnectedActions
              startHref="/api/auth/instagram/start"
              reconnectLabel="Reconnect Instagram"
              disconnecting={disconnecting}
              onDisconnect={onDisconnect}
            />
            <p className="mt-3 text-xs leading-relaxed text-zinc-500">
              Disconnecting removes only Instagram; Facebook stays as it is.
              Instagram posting opens after Meta App Review approves
              Postbeam — connecting now saves your account ready for then.
            </p>
          </>
        ) : (
          <>
            {igStatus.message && !igStatus.reconnectRequired && (
              <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">{igStatus.message}</p>
            )}
            <a href="/api/auth/instagram/start" className="mt-4 inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500">
              {igStatus.reconnectRequired ? "Reconnect Instagram" : "Connect Instagram"}
            </a>
            <p className="mt-3 text-xs leading-relaxed text-zinc-500">
              Meta&apos;s Unified Login will ask you to sign in and select
              your Instagram professional (Business or Creator) account.
              No Facebook Page needed. Postbeam never sees your
              password. Until Meta App Review approves Postbeam, only app
              admins/testers can connect, and Instagram posting stays
              locked until that review passes.
            </p>
          </>
        )}
      </div>
    );
  }
  if (checking || !status) {
    return <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">Checking your Facebook connection…</p>;
  }
  if (!status.configured) {
    return (
      <SetupNeeded
        name="Facebook"
        envLines={"META_APP_ID=your-meta-app-id\nMETA_APP_SECRET=<redacted>"}
        missing={status.missing}
        redirectUri={status.redirectUri}
        consoleName="the Meta developer console (Facebook Login settings)"
        message={status.message}
      />
    );
  }
  const page = status.selectedPage ?? status.pages?.find((pg) => pg.id === status.selectedPageId) ?? null;
  const thisConnected = status.connected && status.platforms?.facebook !== false;
  return (
    <div className="mt-4">
      {status.reconnectRequired && (
        <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
          ⚠️ Your Facebook access expired or was revoked
          {status.message ? ` — ${status.message}` : ""}. Click{" "}
          <strong>Reconnect</strong> below to sign in again.
        </div>
      )}
      {thisConnected && status.user ? (
        <>
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4">
            {page?.pictureUrl || status.user.pictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- avatar from Meta
              <img src={page?.pictureUrl || status.user.pictureUrl || ""} alt="" width={56} height={56} referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-emerald-400/40" />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-red-600/15 text-xl font-bold text-red-600 dark:text-red-400">
                {page?.name?.charAt(0).toUpperCase() ?? "F"}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold text-zinc-900 dark:text-white">{page?.name ?? status.user.name}</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">{page ? `Signed in as ${status.user.name}` : "Facebook account connected"}</p>
            </div>
          </div>
          {!page && (status.pages?.length ?? 0) === 0 && (
            <div className="mt-3 rounded-xl border border-sky-400/30 bg-sky-400/[0.08] p-4 text-sm leading-relaxed text-sky-800 dark:text-sky-200">
              📘 <strong>Profile manual share:</strong> no Page on this account, so Postbeam prepares each Facebook post for you to share to your profile yourself — Meta does not allow apps to auto-post personal profiles. Want automatic posting? Create a Page on Facebook (or get added as admin of one), then tap <strong>Reconnect Facebook</strong> and select it.
            </div>
          )}
          {page && (
            <div className="mt-3 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4 text-sm leading-relaxed text-emerald-800 dark:text-emerald-200">
              ✓ <strong>Page automatic:</strong> Postbeam posts to <strong>{page.name}</strong> automatically. In Create/Bulk you can still choose profile manual share instead when several Pages need a choice.
            </div>
          )}
          {(status.pages?.length ?? 0) > 0 && (
            <div className="mt-3 rounded-xl border border-zinc-900/10 dark:border-white/10 p-4">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">Posting Page</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {status.needsPageSelection
                  ? "You admin more than one Page — choose which Page Postbeam posts to automatically, or use profile manual share in Create/Bulk."
                  : "Postbeam posts to this Page automatically. You can change it anytime."}
              </p>
              <div className="mt-3 space-y-2" role="radiogroup" aria-label="Choose Facebook posting Page">
                {status.pages!.map((pg) => {
                  const active = pg.id === status.selectedPageId;
                  return (
                    <label key={pg.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${active ? "border-red-600/50 bg-red-600/[0.06]" : "border-zinc-900/10 dark:border-white/10"}`}>
                      <input type="radio" name="facebook-posting-page" checked={active} disabled={selectingPage !== null}
                        onChange={() => void choosePage(pg.id)} className="accent-red-600" />
                      {pg.pictureUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- avatar from Meta
                        <img src={pg.pictureUrl} alt="" width={36} height={36} referrerPolicy="no-referrer" className="h-9 w-9 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600/15 text-sm font-bold text-red-600 dark:text-red-400">{pg.name.charAt(0).toUpperCase()}</span>
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-900 dark:text-white">{pg.name}</span>
                      {active && <span className="text-xs font-semibold text-red-600 dark:text-red-400">Posting here</span>}
                      {selectingPage === pg.id && <span className="text-xs text-zinc-500">Saving…</span>}
                    </label>
                  );
                })}
              </div>
              {pageSelectError && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{pageSelectError}</p>}
            </div>
          )}
          <ConnectedActions
            startHref="/api/auth/meta/start?platform=facebook"
            reconnectLabel="Reconnect Facebook"
            disconnecting={disconnecting}
            onDisconnect={onDisconnect}
          />
          <p className="mt-3 text-xs text-zinc-500">
            Disconnecting removes only Facebook; Instagram stays as it is.
          </p>
        </>
      ) : (
        <>
          {status.message && !status.reconnectRequired && (
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">{status.message}</p>
          )}
          <a href="/api/auth/meta/start?platform=facebook" className="mt-4 inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500">
            {status.reconnectRequired ? "Reconnect Facebook" : "Connect Facebook"}
          </a>
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            You&apos;ll sign in with Facebook and approve your account and
            Pages. With a Page, posting is automatic; without one,
            Postbeam prepares a manual share for your profile. Postbeam
            never sees your password. Until Meta App Review approves
            Postbeam, only app admins/testers can connect.
          </p>
        </>
      )}
    </div>
  );
}

function TikTokCardBody({
  status, checking, disconnecting, onDisconnect,
}: {
  status: TikTokStatus | null;
  checking: boolean;
  disconnecting: boolean;
  onDisconnect: () => void;
}) {
  const [opening, setOpening] = useState(false);
  if (checking || !status) {
    return <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">Checking your TikTok connection…</p>;
  }
  if (!status.configured) {
    return (
      <SetupNeeded
        name="TikTok"
        envLines={"TIKTOK_CLIENT_KEY=your-tiktok-client-key\nTIKTOK_CLIENT_SECRET=your-tiktok-client-secret"}
        missing={status.missing}
        redirectUri={status.redirectUri}
        consoleName="the TikTok developer console (Login Kit redirect URI)"
        message={status.message}
      />
    );
  }
  return (
    <div className="mt-4">
      {status.reconnectRequired && (
        <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
          ⚠️ Your TikTok access expired or was revoked
          {status.message ? ` — ${status.message}` : ""}. Click{" "}
          <strong>Reconnect TikTok</strong> below to sign in again.
        </div>
      )}
      {status.connected && status.user ? (
        <>
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4">
            {status.user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- avatar from TikTok
              <img
                src="/api/tiktok/avatar"
                alt=""
                width={56}
                height={56}
                referrerPolicy="no-referrer"
                className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-emerald-400/40"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-red-600/15 text-xl font-bold text-red-600 dark:text-red-400">
                {status.user.displayName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold text-zinc-900 dark:text-white">{status.user.displayName}</p>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                {formatCount(status.user.followerCount)} followers · {formatCount(status.user.videoCount)} videos
              </p>
            </div>
          </div>
          <ConnectedActions
            startHref="/api/auth/tiktok/start?switch=1"
            reconnectLabel="Reconnect / switch account"
            disconnecting={disconnecting}
            onDisconnect={onDisconnect}
          />
          <TikTokTestPost />
          <p className="mt-3 text-xs text-zinc-500">
            ⚠️ Until TikTok audits Postbeam, API posts may stay private.
            📊 Beam will learn your best posting times once publishing is
            approved.
          </p>
        </>
      ) : (
        <>
          {status.message && !status.reconnectRequired && (
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">{status.message}</p>
          )}
          <a
            href={status.reconnectRequired ? "/api/auth/tiktok/start?switch=1" : "/api/auth/tiktok/start"}
            onClick={() => setOpening(true)}
            aria-disabled={opening}
            className="mt-4 inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
          >
            {opening ? "Opening TikTok…" : status.reconnectRequired ? "Reconnect TikTok" : "Connect TikTok"}
          </a>
          {opening && (
            <p className="mt-2 text-xs text-zinc-500">Taking you to TikTok to approve access — if TikTok is slow, give it a few seconds.</p>
          )}
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            You&apos;ll sign in on TikTok&apos;s own page and approve access
            — Postbeam never sees your password. Until TikTok audits
            Postbeam, only app admins/testers can connect and API posts may
            stay private.
          </p>
        </>
      )}
    </div>
  );
}

function LinkedInCardBody({
  status, checking, disconnecting, onDisconnect,
}: {
  status: LinkedInStatus | null;
  checking: boolean;
  disconnecting: boolean;
  onDisconnect: () => void;
}) {
  const [opening, setOpening] = useState(false);
  if (checking || !status) {
    return <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">Checking your LinkedIn connection…</p>;
  }
  if (!status.configured) {
    return (
      <SetupNeeded
        name="LinkedIn"
        envLines={"LINKEDIN_CLIENT_ID=your-linkedin-client-id\nLINKEDIN_CLIENT_SECRET=your-linkedin-client-secret"}
        missing={status.missing}
        redirectUri={status.redirectUri}
        consoleName="the LinkedIn developer app (Auth tab — Authorized redirect URLs)"
        message={status.message}
      />
    );
  }
  const expiresLabel = status.accessTokenExpiresAt
    ? new Date(status.accessTokenExpiresAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
    : null;
  return (
    <div className="mt-4">
      {status.reconnectRequired && (
        <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] p-4 text-sm leading-relaxed text-amber-800 dark:text-amber-200">
          ⚠️ Your LinkedIn access expired (it lasts about 60 days)
          {status.message ? ` — ${status.message}` : ""}. Click{" "}
          <strong>Reconnect LinkedIn</strong> below to sign in again.
        </div>
      )}
      {status.connected && status.user ? (
        <>
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4">
            {status.user.pictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- avatar from LinkedIn
              <img src={status.user.pictureUrl} alt="" width={56} height={56} referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-emerald-400/40" />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-sky-600/15 text-xl font-bold text-sky-700 dark:text-sky-300">
                {status.user.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold text-zinc-900 dark:text-white">{status.user.name}</p>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Personal profile{expiresLabel ? ` · reconnect by ${expiresLabel}` : ""}
              </p>
            </div>
          </div>
          {status.expiringSoon && (
            <p className="mt-3 rounded-lg bg-amber-400/[0.08] px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
              ⚠️ LinkedIn access expires soon{expiresLabel ? ` (${expiresLabel})` : ""}. Reconnect now so scheduled posts do not fail.
            </p>
          )}
          <ConnectedActions
            startHref="/api/auth/linkedin/start"
            reconnectLabel="Reconnect / switch account"
            disconnecting={disconnecting}
            onDisconnect={onDisconnect}
          />
        </>
      ) : (
        <>
          {status.message && !status.reconnectRequired && (
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">{status.message}</p>
          )}
          <a
            href="/api/auth/linkedin/start"
            onClick={() => setOpening(true)}
            aria-disabled={opening}
            className="mt-4 inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500"
          >
            {opening ? "Opening LinkedIn…" : status.reconnectRequired ? "Reconnect LinkedIn" : "Connect LinkedIn"}
          </a>
          {opening && (
            <p className="mt-2 text-xs text-zinc-500">Taking you to LinkedIn to approve access — if LinkedIn is slow, give it a few seconds.</p>
          )}
          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            You&apos;ll sign in on LinkedIn&apos;s own page and approve access
            — Postbeam never sees your password. Posts go to your personal
            profile, not a Company Page.
          </p>
        </>
      )}
    </div>
  );
}

function TikTokTestPost() {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [tiktokOptions, setTiktokOptions] = useState<TikTokPostOptions>(EMPTY_TIKTOK_OPTIONS);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function post() {
    if (!file || !title.trim()) { setErr("Pick a video and give it a title first."); return; }
    const tiktokProblem = validateTikTokOptions(tiktokOptions);
    if (tiktokProblem) { setErr(tiktokProblem); return; }
    setBusy(true); setErr(null);
    try {
      const { publishToTikTok } = await import("@/lib/publish");
      await publishToTikTok(file, title.trim(), setMsg, tiktokOptions);
      setMsg("✅ Posted to TikTok (private until audit approves public posting). Check your TikTok profile.");
    } catch (e) { setErr(e instanceof Error ? e.message : "TikTok post failed."); setMsg(null); }
    finally { setBusy(false); }
  }
  return (
    <div className="mt-4 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <p className="text-sm font-semibold text-zinc-900 dark:text-white">Post a video to TikTok</p>
      <p className="mt-1 text-xs text-zinc-500">Direct Post via Content Posting API. Choose your TikTok privacy and interaction settings below.</p>
      <TikTokPostOptionsPanel value={tiktokOptions} onChange={setTiktokOptions} />
      <input type="file" accept="video/*" className="mt-3 block w-full text-sm" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !title && !isHashLikeName(f.name)) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ")); }} />
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Video title / caption" className="mt-3 w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700" />
      <button type="button" disabled={busy} onClick={post} className="mt-3 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-50">{busy ? "Posting…" : "Post to TikTok"}</button>
      {msg && <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-300">{msg}</p>}
      {err && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{err}</p>}
    </div>
  );
}

function LockedPlanBody({ neededName }: { platformName: string; planName: string; neededName: string; connected: boolean }) {
  return (
    <div className="mt-4">
      <Link href="/billing" className="inline-block rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500">
        Upgrade to {neededName} ↗
      </Link>
    </div>
  );
}
