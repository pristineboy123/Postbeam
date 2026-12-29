"use client";

import { upload } from "@vercel/blob/client";
import type { PlatformId, ScheduledPost } from "./types";
import type { TikTokPostOptions } from "./tiktokOptions";
import type { YouTubePostOptions } from "./youtubeOptions";

async function memberId(): Promise<string> {
  const res = await fetch("/api/auth/session", { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as {
    signedIn?: boolean; memberId?: string;
  };
  if (!data.signedIn || !data.memberId) {
    throw new Error("Sign in with Google first, then schedule your post.");
  }
  return data.memberId;
}

/**
 * Upload the video to Postbeam's private storage, then create the scheduled
 * post on the server so it publishes at the chosen time even if the member
 * is offline. Throws with a plain-language message on failure.
 */
export async function schedulePostOnServer(input: {
  file: File;
  title: string;
  caption: string;
  firstComment?: string;
  platforms: PlatformId[];
  scheduledAt: Date;
  thumbnail?: File | null;
  tiktokOptions?: TikTokPostOptions | null;
  youtubeOptions?: YouTubePostOptions | null;
  facebookDestination?: "page" | "profile";
  onProgress?: (msg: string) => void;
}): Promise<{ post: ScheduledPost; note?: string }> {
  const id = await memberId();
  const safeName = input.file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "video.mp4";
  input.onProgress?.("Uploading video to Postbeam storage…");
  const blob = await upload(`scheduled/${id}/${Date.now()}-${safeName}`, input.file, {
    access: "private",
    handleUploadUrl: "/api/posts/upload",
    multipart: input.file.size > 8 * 1024 * 1024,
    contentType: input.file.type || "video/mp4",
    onUploadProgress: ({ percentage }) => {
      input.onProgress?.(`Uploading video… ${Math.round(percentage)}%`);
    },
  });
  let thumbnailBlob: { pathname: string } | null = null;
  if (input.thumbnail) {
    input.onProgress?.("Uploading thumbnail…");
    thumbnailBlob = await upload(
      `scheduled/${id}/thumb-${Date.now()}-thumbnail.jpg`,
      input.thumbnail,
      {
        access: "private",
        handleUploadUrl: "/api/posts/upload",
        contentType: input.thumbnail.type || "image/jpeg",
      },
    );
  }
  input.onProgress?.("Saving scheduled post…");
  const res = await fetch("/api/posts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: input.title,
      caption: input.caption,
      firstComment: input.firstComment,
      platforms: input.platforms,
      scheduledAt: input.scheduledAt.toISOString(),
      videoPathname: blob.pathname,
      videoName: input.file.name,
      videoSize: input.file.size,
      videoType: input.file.type || "video/mp4",
      thumbnailPathname: thumbnailBlob?.pathname ?? null,
      thumbnailName: input.thumbnail?.name ?? null,
      thumbnailSize: input.thumbnail?.size ?? null,
      thumbnailType: input.thumbnail?.type || null,
      tiktokOptions: input.tiktokOptions ?? null,
      youtubeOptions: input.youtubeOptions ?? null,
      facebookDestination: input.facebookDestination,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    post?: ScheduledPost; note?: string; error?: string;
  };
  if (!res.ok || !data.post) {
    throw new Error(data.error ?? "Could not schedule that post. Please try again.");
  }
  window.dispatchEvent(new Event("pristine-posts-changed"));
  return { post: data.post, note: data.note };
}

/**
 * Post-now Facebook profile path: upload the video to private storage and
 * create a ready-to-share package (status "manual") the member can reopen
 * from Dashboard/Posts/Calendar until they mark it shared. Other
 * platforms' real results ride along; Facebook is never marked posted.
 */
export async function createManualSharePackage(input: {
  file: File;
  title: string;
  caption: string;
  firstComment?: string;
  platforms: PlatformId[];
  publishResults: Record<string, import("./types").PublishResult>;
  onProgress?: (msg: string) => void;
}): Promise<ScheduledPost> {
  const id = await memberId();
  const safeName = input.file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "video.mp4";
  input.onProgress?.("Preparing Facebook manual share…");
  const blob = await upload(`scheduled/${id}/manual-${Date.now()}-${safeName}`, input.file, {
    access: "private",
    handleUploadUrl: "/api/posts/upload",
    multipart: input.file.size > 8 * 1024 * 1024,
    contentType: input.file.type || "video/mp4",
  });
  const res = await fetch("/api/posts/manual-share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: input.title,
      caption: input.caption,
      firstComment: input.firstComment,
      platforms: input.platforms,
      videoPathname: blob.pathname,
      videoName: input.file.name,
      videoSize: input.file.size,
      videoType: input.file.type || "video/mp4",
      publishResults: input.publishResults,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { post?: ScheduledPost; error?: string };
  if (!res.ok || !data.post) throw new Error(data.error ?? "Could not prepare the Facebook manual share.");
  window.dispatchEvent(new Event("pristine-posts-changed"));
  return data.post;
}
