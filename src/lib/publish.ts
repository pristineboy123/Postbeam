import { upload } from "@vercel/blob/client";
import { planTikTokChunkRanges } from "./tiktokChunks";
import type { TikTokPostOptions } from "./tiktokOptions";
import { resolveYouTubeUpload, type YouTubePostOptions } from "./youtubeOptions";

export type PublishProgress = (msg: string) => void;

async function fetchRetry(url: string, init: RequestInit, tries = 5): Promise<Response> {
  let lastError: unknown = null;
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url, init);
      if ((res.status < 500 && res.status !== 429) || i === tries - 1) return res;
    } catch (e) {
      lastError = e;
      if (i === tries - 1) throw e;
    }
    await new Promise((r) => setTimeout(r, Math.min(1500 * 2 ** i, 12000)));
  }
  throw lastError instanceof Error ? lastError : new Error("Network error — check your connection and try again.");
}

export async function publishToYouTube(file: File, title: string, caption: string, onProgress: PublishProgress, thumbnail?: File | null, youtubeOptions?: YouTubePostOptions | null): Promise<string> {
  onProgress("YouTube: starting upload…");
  const yt = resolveYouTubeUpload({ title, caption, options: youtubeOptions });
  const initRes = await fetch("/api/youtube/upload", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileSize: file.size, fileType: file.type || "video/*", title: yt.title, description: yt.description, tags: yt.tags, privacyStatus: yt.privacyStatus }),
  });
  const init = (await initRes.json().catch(() => ({}))) as { started?: boolean; chunkBytes?: number; error?: string };
  if (!initRes.ok || !init.started) throw new Error(init.error ?? "YouTube upload could not start. Connect YouTube in Accounts first.");
  const chunkBytes = init.chunkBytes || 4 * 1024 * 1024;
  let offset = 0;
  let noProgress = 0;
  while (offset < file.size) {
    const chunk = file.slice(offset, offset + chunkBytes);
    const res = await fetchRetry(`/api/youtube/upload/chunk?offset=${offset}`, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: chunk });
    const data = (await res.json().catch(() => ({}))) as { complete?: boolean; receivedBytes?: number; video?: { id?: string; url: string }; error?: string };
    if (!res.ok) {
      const raw = data.error ?? "YouTube chunk upload failed.";
      throw new Error(
        /^(terminated|fetch failed)$/i.test(raw.trim())
          ? `YouTube upload connection dropped at ${Math.round((offset / file.size) * 100)}%. Post again with only YouTube ticked to retry without duplicates.`
          : raw,
      );
    }
    if (data.complete && data.video?.url) {
      let note = "";
      if (thumbnail && data.video.id) {
        onProgress("YouTube: setting thumbnail…");
        try {
          const thumbRes = await fetch(`/api/youtube/thumbnail?videoId=${encodeURIComponent(data.video.id)}`, {
            method: "POST", headers: { "Content-Type": thumbnail.type || "image/jpeg" }, body: thumbnail,
          });
          const thumbData = (await thumbRes.json().catch(() => ({}))) as { set?: boolean; error?: string };
          note = thumbRes.ok && thumbData.set ? " · thumbnail set ✓" : ` · thumbnail not set (${thumbData.error ?? "YouTube refused it"})`;
        } catch { note = " · thumbnail not set (network error)"; }
      }
      onProgress("YouTube: posted ✓");
      return `${data.video.url}${note}`;
    }
    const received = Math.min(data.receivedBytes ?? offset + chunk.size, file.size);
    if (received <= offset) {
      // Google reported no new bytes: resend this chunk a few times
      // (the server resumes from Google's offset) instead of creeping
      // forward one byte and misaligning every later chunk.
      noProgress += 1;
      if (noProgress > 5) {
        throw new Error(
          `YouTube stopped accepting the upload at ${Math.round((offset / file.size) * 100)}%. Post again with only YouTube ticked to retry without duplicates.`,
        );
      }
      onProgress(`YouTube: connection hiccup — resuming at ${Math.round((offset / file.size) * 100)}%…`);
      await new Promise((r) => setTimeout(r, 2000 * noProgress));
      continue;
    }
    noProgress = 0;
    offset = received;
    onProgress(`YouTube: uploading ${Math.round((offset / file.size) * 100)}%`);
  }
  throw new Error("YouTube upload finished without a video link.");
}

export async function publishToTikTok(file: File, title: string, onProgress: PublishProgress, tiktokOptions?: TikTokPostOptions, thumbnail?: File | null): Promise<string> {
  onProgress("TikTok: starting post…");
  const initRes = await fetch("/api/tiktok/publish", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, fileSize: file.size, tiktokOptions }),
  });
  const init = (await initRes.json().catch(() => ({}))) as { started?: boolean; chunkBytes?: number; uploadUrl?: string; error?: string };
  if (!initRes.ok || !init.started || !init.uploadUrl) throw new Error(init.error ?? "TikTok post could not start. Connect TikTok in Accounts first.");
  const chunkBytes = init.chunkBytes || 10 * 1024 * 1024;
  // Exact planned ranges: remainder merges into the final chunk, matching
  // the total_chunk_count declared at init (extra chunks get HTTP 416).
  for (const range of planTikTokChunkRanges(file.size, chunkBytes)) {
    const chunk = file.slice(range.offset, range.offset + range.size);
    const res = await fetchRetry(init.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "video/mp4", "Content-Range": range.contentRange }, body: chunk });
    if (!res.ok) throw new Error(`TikTok chunk upload failed (${res.status}).`);
    onProgress(`TikTok: uploading ${Math.round(((range.offset + range.size) / file.size) * 100)}%`);
  }
  onProgress("TikTok: processing…");
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const res = await fetch("/api/tiktok/publish/status", { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { status?: string; failReason?: string | null };
    if (data.status === "PUBLISH_COMPLETE") { onProgress("TikTok: posted ✓"); return thumbnail ? "thumbnail not set (TikTok has no custom-cover API — cover comes from the video)" : ""; }
    onProgress(`TikTok: ${data.status ?? "processing"}…`);
    if (data.status === "FAILED") throw new Error(`TikTok processing failed${data.failReason ? `: ${data.failReason}` : ""}.`);
  }
  throw new Error("TikTok is still processing after 2 minutes — check TikTok Inbox/private tab, it may appear shortly.");
}

export async function publishToFacebook(file: File, title: string, caption: string, onProgress: PublishProgress, thumbnail?: File | null): Promise<string> {
  onProgress("Facebook: starting upload…");
  const initRes = await fetch("/api/meta/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileSize: file.size }) });
  const init = (await initRes.json().catch(() => ({}))) as { started?: boolean; chunkBytes?: number; pageName?: string; error?: string };
  if (!initRes.ok || !init.started) throw new Error(init.error ?? "Facebook upload could not start. Connect Facebook in Accounts first.");
  const chunkBytes = init.chunkBytes || 4 * 1024 * 1024;
  let offset = 0;
  while (offset < file.size) {
    const chunk = file.slice(offset, offset + chunkBytes);
    const res = await fetchRetry(`/api/meta/publish/chunk?offset=${offset}`, { method: "PUT", headers: { "Content-Type": file.type || "video/mp4" }, body: chunk });
    const data = (await res.json().catch(() => ({}))) as { receivedBytes?: number; error?: string };
    if (!res.ok) throw new Error(data.error ?? "Facebook chunk upload failed.");
    offset = Math.max(offset + 1, Math.min(data.receivedBytes ?? offset + chunk.size, file.size));
    onProgress(`Facebook: uploading ${Math.round((offset / file.size) * 100)}%`);
  }
  const finishForm = new FormData();
  finishForm.set("title", title);
  finishForm.set("description", caption);
  if (thumbnail) finishForm.set("thumbnail", thumbnail);
  const finRes = await fetch("/api/meta/publish/finish", { method: "POST", body: finishForm });
  const fin = (await finRes.json().catch(() => ({}))) as { published?: boolean; pageName?: string; thumbnailSet?: boolean; thumbnailError?: string; error?: string };
  if (!finRes.ok || !fin.published) throw new Error(fin.error ?? "Facebook publish failed.");
  onProgress("Facebook: posted ✓");
  const base = fin.pageName ?? init.pageName ?? "Facebook Page";
  if (!thumbnail) return base;
  return fin.thumbnailSet ? `${base} · thumbnail set ✓` : `${base} · thumbnail not set (${fin.thumbnailError ?? "Facebook refused it"})`;
}

export async function publishToInstagram(file: File, title: string, caption: string, onProgress: PublishProgress, thumbnail?: File | null): Promise<string> {
  onProgress("Instagram: starting upload…");
  const fullCaption = caption ? `${title}\n\n${caption}` : title;
  // Meta's rupload takes ONE POST from offset to end-of-file; small
  // partial chunk POSTs never advance its accepted offset (412
  // OffsetInvalidError). So stage the file in private Blob storage
  // (any size) and let the server stream it to Meta in one request.
  const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
  const session = (await sessionRes.json().catch(() => ({}))) as {
    signedIn?: boolean; memberId?: string;
  };
  if (!session.signedIn || !session.memberId) {
    throw new Error("Sign in with Google first, then post to Instagram.");
  }
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "video.mp4";
  const blob = await upload(
    `scheduled/${session.memberId}/ig-now-${Date.now()}-${safeName}`,
    file,
    {
      access: "private",
      handleUploadUrl: "/api/posts/upload",
      multipart: file.size > 8 * 1024 * 1024,
      contentType: file.type || "video/mp4",
      onUploadProgress: ({ percentage }) => {
        onProgress(`Instagram: uploading ${Math.round(percentage)}%`);
      },
    },
  );
  onProgress("Instagram: sending to Instagram…");
  const res = await fetch("/api/instagram/publish", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileSize: file.size,
      caption: fullCaption.slice(0, 2200),
      videoPathname: blob.pathname,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    published?: boolean; permalink?: string | null; username?: string | null; error?: string;
  };
  if (!res.ok || !data.published) {
    throw new Error(data.error ?? "Instagram publish failed. Connect Instagram in Accounts first.");
  }
  onProgress("Instagram: posted ✓");
  const base = data.permalink ?? (data.username ? `@${data.username}` : "Instagram");
  // Reels container cover_url needs a public image URL; Postbeam thumbnails
  // are private, so Instagram picks the cover from the video itself.
  return thumbnail
    ? `${base} · thumbnail not set (Instagram cover comes from the video — no uploaded-cover option)`
    : base;
}

export async function publishToLinkedIn(file: File, title: string, caption: string, onProgress: PublishProgress, thumbnail?: File | null): Promise<string> {
  onProgress("LinkedIn: starting upload…");
  // LinkedIn upload parts are instructed byte ranges sent server-side, so
  // stage the file in private Blob storage (any size, multipart) and let
  // the server send the parts, wait for processing, and create the post.
  const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
  const session = (await sessionRes.json().catch(() => ({}))) as {
    signedIn?: boolean; memberId?: string;
  };
  if (!session.signedIn || !session.memberId) {
    throw new Error("Sign in with Google first, then post to LinkedIn.");
  }
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "video.mp4";
  const blob = await upload(
    `scheduled/${session.memberId}/li-now-${Date.now()}-${safeName}`,
    file,
    {
      access: "private",
      handleUploadUrl: "/api/posts/upload",
      multipart: file.size > 8 * 1024 * 1024,
      contentType: file.type || "video/mp4",
      onUploadProgress: ({ percentage }) => {
        onProgress(`LinkedIn: uploading ${Math.round(percentage)}%`);
      },
    },
  );
  onProgress("LinkedIn: sending to LinkedIn…");
  const res = await fetch("/api/linkedin/publish", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileSize: file.size,
      title: title.slice(0, 200),
      caption: caption.slice(0, 3000),
      videoPathname: blob.pathname,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    published?: boolean; url?: string; name?: string; error?: string;
  };
  if (!res.ok || !data.published) {
    throw new Error(data.error ?? "LinkedIn publish failed. Connect LinkedIn in Accounts first.");
  }
  onProgress("LinkedIn: posted ✓");
  const base = data.url ?? data.name ?? "LinkedIn";
  return thumbnail
    ? `${base} · thumbnail not set (LinkedIn cover comes from the video — no uploaded-cover option)`
    : base;
}
