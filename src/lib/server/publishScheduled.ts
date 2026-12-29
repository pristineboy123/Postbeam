import type { NextRequest } from "next/server";
import { del, get } from "@vercel/blob";
import type { PlatformId } from "../types";
import { planHasPlatform, type PlanId } from "../features";
import { getMemberById } from "./db";
import {
  claimDuePosts,
  finishScheduledPost,
  listExpiredManualShares,
  loadPlatformConnection,
  recordSchedulerRun,
  resolveManualShare,
  savePlatformConnection,
  type ScheduledPostRow,
} from "./scheduled";
import { MANUAL_SHARE_EXPIRY_DAYS, manualPendingResult } from "../facebookDestination";
import {
  ensureFreshConnection,
  getYouTubeConfig,
  setYouTubeThumbnail,
  startResumableUpload,
  uploadChunk,
  type YouTubeConnection,
} from "./youtube";
import {
  ensureFreshTikTokConnection,
  fetchTikTokPublishStatus,
  getTikTokConfig,
  initTikTokDirectPost,
  isTikTokConnectionCurrent,
  TIKTOK_RECONNECT_MESSAGE,
  type TikTokConnection,
} from "./tiktok";
import { getMetaConfig, selectedMetaPage, setFacebookVideoThumbnail, type MetaConnection } from "./meta";
import {
  getInstagramConfig,
  type InstagramConnection,
} from "./instagram";
import { publishInstagramFromBlob } from "./instagramBlob";
import {
  ensureFreshLinkedInConnection,
  getLinkedInConfig,
  type LinkedInConnection,
} from "./linkedin";
import { publishLinkedInFromBlob } from "./linkedinBlob";
import { planTikTokChunkRanges } from "../tiktokChunks";
import { resolveYouTubeUpload } from "../youtubeOptions";

const GRAPH = "https://graph.facebook.com/v21.0";
const MAX_ATTEMPTS = 5;

/** Read a private blob as exact-size chunks without loading the whole video into memory. */
async function* blobChunks(pathname: string, chunkBytes: number): AsyncGenerator<Uint8Array> {
  const result = await get(pathname, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new Error("The scheduled video file could not be found in storage. Please schedule it again.");
  }
  const reader = result.stream.getReader();
  let buffer = new Uint8Array(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value?.byteLength) continue;
    const merged = new Uint8Array(buffer.byteLength + value.byteLength);
    merged.set(buffer, 0);
    merged.set(value, buffer.byteLength);
    buffer = merged;
    while (buffer.byteLength >= chunkBytes) {
      yield buffer.slice(0, chunkBytes);
      buffer = buffer.slice(chunkBytes);
    }
  }
  if (buffer.byteLength > 0) yield buffer;
}

/** Read a private blob sliced into exactly the given chunk sizes, in order. */
async function* blobChunksBySizes(
  pathname: string,
  sizes: number[],
): AsyncGenerator<Uint8Array> {
  const result = await get(pathname, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new Error("The scheduled video file could not be found in storage. Please schedule it again.");
  }
  const reader = result.stream.getReader();
  let buffer = new Uint8Array(0);
  let index = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value?.byteLength) continue;
    const merged = new Uint8Array(buffer.byteLength + value.byteLength);
    merged.set(buffer, 0);
    merged.set(value, buffer.byteLength);
    buffer = merged;
    while (index < sizes.length && buffer.byteLength >= sizes[index]) {
      yield buffer.slice(0, sizes[index]);
      buffer = buffer.slice(sizes[index]);
      index += 1;
    }
  }
  if (buffer.byteLength > 0) {
    if (index >= sizes.length) {
      throw new Error("The stored video is larger than its recorded size. Please schedule it again.");
    }
    yield buffer;
    index += 1;
  }
  if (index < sizes.length) {
    throw new Error("The stored video is smaller than its recorded size. Please schedule it again.");
  }
}

/** Load the optional custom thumbnail from private storage, if the post has one. */
async function loadThumbnail(
  post: ScheduledPostRow,
): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!post.thumbnailPathname) return null;
  const result = await get(post.thumbnailPathname, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  const bytes = new Uint8Array(await new Response(result.stream).arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > 2 * 1024 * 1024) return null;
  return { bytes, type: post.thumbnailType || "image/jpeg" };
}

async function publishYouTube(request: NextRequest, post: ScheduledPostRow): Promise<string> {
  const config = getYouTubeConfig(request);
  if (!config.configured) throw new Error("YouTube is not configured on Postbeam yet.");
  const stored = await loadPlatformConnection<YouTubeConnection>(post.memberId, "youtube");
  if (!stored) throw new Error("YouTube is not connected for scheduled posting. Open Accounts and reconnect YouTube once.");
  const { connection, changed } = await ensureFreshConnection(config, stored);
  if (changed) await savePlatformConnection(post.memberId, "youtube", connection, connection.channel.title);
  const size = post.videoSize ?? 0;
  const yt = resolveYouTubeUpload({ title: post.title, caption: post.caption, options: post.youtubeOptions });
  const sessionUrl = await startResumableUpload(connection.accessToken, {
    fileSize: size,
    fileType: post.videoType || "video/*",
    title: yt.title,
    description: yt.description,
    tags: yt.tags,
    privacyStatus: yt.privacyStatus,
  });
  const session = {
    sessionUrl,
    totalBytes: size,
    fileType: post.videoType || "video/*",
    privacyStatus: yt.privacyStatus,
    startedAt: new Date().toISOString(),
  };
  let offset = 0;
  for await (const chunk of blobChunks(post.videoPathname as string, 4 * 1024 * 1024)) {
    const buf = chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer;
    const res = await uploadChunk(connection.accessToken, session, buf, offset);
    if (res.complete) {
      const thumbnail = await loadThumbnail(post).catch(() => null);
      if (thumbnail) {
        try {
          await setYouTubeThumbnail(connection.accessToken, res.video.id, thumbnail.bytes, thumbnail.type);
          return `${res.video.url} · thumbnail set ✓`;
        } catch (e) {
          return `${res.video.url} · thumbnail not set (${e instanceof Error ? e.message : "YouTube refused it"})`;
        }
      }
      return res.video.url;
    }
    offset = res.receivedBytes; // uploadChunk guarantees the whole chunk landed or throws
  }
  throw new Error("YouTube upload finished without a video link.");
}

async function publishTikTok(request: NextRequest, post: ScheduledPostRow): Promise<string> {
  const config = getTikTokConfig(request);
  if (!config.configured) throw new Error("TikTok is not configured on Postbeam yet.");
  const stored = await loadPlatformConnection<TikTokConnection>(post.memberId, "tiktok");
  if (!stored) throw new Error("TikTok is not connected for scheduled posting. Open Accounts and reconnect TikTok once.");
  if (!(await isTikTokConnectionCurrent(config, stored))) throw new Error(TIKTOK_RECONNECT_MESSAGE);
  const { connection, changed } = await ensureFreshTikTokConnection(config, stored);
  if (changed) await savePlatformConnection(post.memberId, "tiktok", connection, connection.user.displayName);
  const size = post.videoSize ?? 0;
  const title = post.caption ? `${post.title} ${post.caption}` : post.title;
  const init = await initTikTokDirectPost(connection.accessToken, title, size, post.tiktokOptions);
  // TikTok chunk rule: total_chunk_count = floor(size / chunk_size) and the
  // remainder merges into the final chunk. Sending an extra small remainder
  // chunk is rejected with 416 Range Not Satisfiable.
  const ranges = planTikTokChunkRanges(size, init.chunkBytes);
  if (ranges.length !== init.totalChunks) {
    throw new Error("TikTok upload plan mismatch. Please schedule the post again.");
  }
  let index = 0;
  for await (const chunk of blobChunksBySizes(
    post.videoPathname as string,
    ranges.map((r) => r.size),
  )) {
    const range = ranges[index];
    index += 1;
    if (chunk.byteLength !== range.size) {
      throw new Error("The stored video size does not match the scheduled post. Please schedule it again.");
    }
    let lastError: Error | null = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const res = await fetch(init.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": post.videoType || "video/mp4",
            "Content-Length": String(chunk.byteLength),
            "Content-Range": range.contentRange,
          },
          body: chunk as BodyInit,
          cache: "no-store",
        });
        if (res.ok) {
          lastError = null;
          break;
        }
        const detail = (await res.text().catch(() => "")).slice(0, 200);
        lastError = new Error(
          `TikTok chunk upload failed (${res.status})${detail ? `: ${detail}` : ""}.`,
        );
        // Only transient failures are worth retrying; a 4xx range/auth
        // rejection will fail identically on every retry.
        if (res.status < 500 && res.status !== 429) break;
      } catch (e) {
        lastError = e instanceof Error ? e : new Error("TikTok chunk upload failed.");
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }
    if (lastError) throw lastError;
  }
  if (index !== ranges.length) {
    throw new Error("TikTok upload ended early. Please schedule the post again.");
  }
  for (let i = 0; i < 30; i += 1) {
    await new Promise((r) => setTimeout(r, 3000));
    const status = await fetchTikTokPublishStatus(connection.accessToken, init.publishId);
    if (status.status === "PUBLISH_COMPLETE") {
      const id = status.publicaly_available_post_id?.[0];
      const base = id ? `https://www.tiktok.com/video/${id}` : "TikTok post published";
      return post.thumbnailPathname
        ? `${base} · thumbnail not set (TikTok has no custom-cover API — cover comes from the video)`
        : base;
    }
    if (status.status === "FAILED") {
      throw new Error(`TikTok processing failed${status.fail_reason ? `: ${status.fail_reason}` : ""}.`);
    }
  }
  throw new Error("TikTok is still processing — check your TikTok profile shortly.");
}

async function publishFacebook(request: NextRequest, post: ScheduledPostRow): Promise<string> {
  const config = getMetaConfig(request);
  if (!config.configured) throw new Error("Facebook is not configured on Postbeam yet.");
  const conn = await loadPlatformConnection<MetaConnection>(post.memberId, "meta");
  const page = selectedMetaPage(conn);
  if (!conn) throw new Error("Facebook is not connected for scheduled posting. Open Accounts and reconnect Facebook once.");
  if (!page) throw new Error(conn.pages.length > 1 ? "Choose which Facebook Page to post to in Accounts, or recreate the post using profile manual share." : "No Facebook Page on this account — recreate the post and it will use profile manual share.");
  const size = post.videoSize ?? 0;
  const startRes = await fetch(`${GRAPH}/${page.id}/videos`, {
    method: "POST",
    body: new URLSearchParams({
      upload_phase: "start",
      file_size: String(size),
      access_token: page.accessToken,
    }),
    cache: "no-store",
  });
  const start = (await startRes.json().catch(() => ({}))) as {
    upload_session_id?: string; video_id?: string; error?: { message?: string };
  };
  if (!startRes.ok || !start.upload_session_id) {
    throw new Error(start.error?.message ?? "Facebook upload could not start.");
  }
  let offset = 0;
  for await (const chunk of blobChunks(post.videoPathname as string, 4 * 1024 * 1024)) {
    const form = new FormData();
    form.set("upload_phase", "transfer");
    form.set("upload_session_id", start.upload_session_id);
    form.set("start_offset", String(offset));
    form.set("access_token", page.accessToken);
    form.set("video_file_chunk", new Blob([chunk as BlobPart]), "chunk.mp4");
    const res = await fetch(`${GRAPH}/${page.id}/videos`, { method: "POST", body: form, cache: "no-store" });
    const data = (await res.json().catch(() => ({}))) as { start_offset?: string; error?: { message?: string } };
    if (!res.ok) throw new Error(data.error?.message ?? "Facebook chunk upload failed.");
    offset = Math.max(offset + chunk.byteLength, Number(data.start_offset ?? 0));
  }
  const finRes = await fetch(`${GRAPH}/${page.id}/videos`, {
    method: "POST",
    body: new URLSearchParams({
      upload_phase: "finish",
      upload_session_id: start.upload_session_id,
      access_token: page.accessToken,
      title: post.title,
      description: post.caption,
      published: "true",
    }),
    cache: "no-store",
  });
  const fin = (await finRes.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string } };
  if (!finRes.ok || !fin.success) throw new Error(fin.error?.message ?? "Facebook publish failed.");
  const url = start.video_id ? `https://www.facebook.com/watch/?v=${start.video_id}` : page.name;
  const thumbnail = await loadThumbnail(post).catch(() => null);
  if (thumbnail && start.video_id) {
    try {
      await setFacebookVideoThumbnail(page.accessToken, start.video_id, thumbnail.bytes, thumbnail.type);
      return `${url} · thumbnail set ✓`;
    } catch (e) {
      return `${url} · thumbnail not set (${e instanceof Error ? e.message : "Facebook refused it"})`;
    }
  }
  return url;
}

async function publishInstagram(request: NextRequest, post: ScheduledPostRow): Promise<string> {
  const config = getInstagramConfig(request);
  if (!config.configured) throw new Error("Instagram is not configured on Postbeam yet.");
  const conn = await loadPlatformConnection<InstagramConnection>(post.memberId, "instagram");
  if (!conn) throw new Error("Instagram is not connected for scheduled posting. Open Accounts and reconnect Instagram once.");
  const size = post.videoSize ?? 0;
  if (!size || !post.videoPathname) throw new Error("The scheduled video is missing. Please schedule it again.");
  const caption = post.caption ? `${post.title}\n\n${post.caption}` : post.title;
  // One streamed rupload POST from Blob (resumes at Meta's offset on
  // 412) — partial chunk POSTs never advance Meta's accepted offset.
  const { permalink, username } = await publishInstagramFromBlob(
    conn, caption, post.videoPathname, size,
  );
  const base = permalink ?? (username ? `@${username}` : "Instagram post published");
  return post.thumbnailPathname
    ? `${base} · thumbnail not set (Instagram cover comes from the video — no uploaded-cover option)`
    : base;
}

async function publishLinkedIn(request: NextRequest, post: ScheduledPostRow): Promise<string> {
  const config = getLinkedInConfig(request);
  if (!config.configured) throw new Error("LinkedIn is not configured on Postbeam yet — the owner still needs to add the LinkedIn developer app keys.");
  const stored = await loadPlatformConnection<LinkedInConnection>(post.memberId, "linkedin");
  if (!stored) throw new Error("LinkedIn is not connected for scheduled posting. Open Accounts and reconnect LinkedIn once.");
  const { connection, changed } = await ensureFreshLinkedInConnection(config, stored);
  if (changed) await savePlatformConnection(post.memberId, "linkedin", connection, connection.user.name);
  const size = post.videoSize ?? 0;
  if (!size || !post.videoPathname) throw new Error("The scheduled video is missing. Please schedule it again.");
  const commentary = post.caption ? `${post.title}\n\n${post.caption}` : post.title;
  const url = await publishLinkedInFromBlob(config, connection, {
    title: post.title,
    commentary: commentary.slice(0, 3000),
    videoPathname: post.videoPathname,
    fileSize: size,
  });
  return post.thumbnailPathname
    ? `${url} · thumbnail not set (LinkedIn cover comes from the video — no uploaded-cover option)`
    : url;
}

const PUBLISHERS: Partial<Record<PlatformId, (r: NextRequest, p: ScheduledPostRow) => Promise<string>>> = {
  youtube: publishYouTube,
  tiktok: publishTikTok,
  facebook: publishFacebook,
  instagram: publishInstagram,
  linkedin: publishLinkedIn,
};

export interface SchedulerSummary {
  claimed: number;
  posted: number;
  failed: number;
  dryRun: number;
}

export async function processDueScheduledPosts(
  request: NextRequest,
  limit = 3,
): Promise<SchedulerSummary> {
  // Expire stale manual-share packages and free their stored video.
  for (const stale of await listExpiredManualShares().catch(() => [])) {
    await resolveManualShare(stale.memberId, stale.id, "expired").catch(() => null);
    if (stale.videoPathname) await del(stale.videoPathname).catch(() => undefined);
    if (stale.thumbnailPathname) await del(stale.thumbnailPathname).catch(() => undefined);
  }
  const due = await claimDuePosts(limit);
  const summary: SchedulerSummary = { claimed: due.length, posted: 0, failed: 0, dryRun: 0 };
  for (const post of due) {
    const attempts = post.attempts + 1;
    if (post.dryRun) {
      summary.dryRun += 1;
      await finishScheduledPost(post.id, {
        status: "posted",
        results: { dry_run: { ok: true, at: new Date().toISOString() } },
        error: null,
        attempts,
        nextAttemptAt: null,
      });
      continue;
    }
    const member = await getMemberById(post.memberId).catch(() => null);
    const plan = (member?.plan ?? "free") as PlanId;
    const results: ScheduledPostRow["results"] = { ...post.results };
    const errors: string[] = [];
    let anyOk = Object.values(results).some((r) => r.ok);
    // Platforms in parallel: a 443MB video to YouTube+TikTok+Instagram
    // sequentially can outlive the function's maxDuration; in parallel
    // the whole post fits, and one platform failing never blocks others.
    await Promise.all(post.platforms.map(async (platform) => {
      if (results[platform]?.ok) return; // already posted there on an earlier attempt
      if (platform === "facebook" && results.facebook?.manual === "pending") return;
      if (platform === "facebook" && post.facebookDestination === "profile") {
        // Meta does not allow apps to auto-post personal profiles:
        // prepare the manual-share package, never fake a post.
        if (member?.blocked) {
          results.facebook = { ok: false, error: "This Postbeam account is suspended.", at: new Date().toISOString() };
          errors.push("facebook: This Postbeam account is suspended.");
        } else if (!planHasPlatform(plan, platform)) {
          results.facebook = { ok: false, error: "facebook is not included in the current plan.", at: new Date().toISOString() };
          errors.push("facebook: facebook is not included in the current plan.");
        } else {
          results.facebook = manualPendingResult();
        }
        return;
      }
      const publisher = PUBLISHERS[platform];
      try {
        if (!publisher) {
          throw new Error(`${platform} scheduled posting is not available yet.`);
        }
        if (member?.blocked) throw new Error("This Postbeam account is suspended.");
        if (!planHasPlatform(plan, platform)) {
          throw new Error(`${platform} is not included in the current plan.`);
        }
        if (!post.videoPathname) throw new Error("The scheduled video file is missing. Please schedule it again.");
        const url = await publisher(request, post);
        results[platform] = { ok: true, url, at: new Date().toISOString() };
        anyOk = true;
      } catch (e) {
        const message = e instanceof Error ? e.message : "Publishing failed.";
        results[platform] = { ok: false, error: message, at: new Date().toISOString() };
        errors.push(`${platform}: ${message}`);
      }
    }));
    const manualPending = results.facebook?.manual === "pending";
    const autoPlatforms = post.platforms.filter((p) => !(p === "facebook" && manualPending));
    const allAutoOk = autoPlatforms.every((p) => results[p]?.ok);
    const allOk = post.platforms.every((p) => results[p]?.ok);
    if (manualPending && (allAutoOk || attempts >= MAX_ATTEMPTS)) {
      // Other platforms are done (or out of retries); keep the video
      // until the member marks the profile share shared/dismissed.
      summary.posted += 1;
      await finishScheduledPost(post.id, {
        status: "manual",
        results,
        error: errors.length ? errors.join(" ") : null,
        attempts,
        nextAttemptAt: null,
        manualExpiresAt: new Date(Date.now() + MANUAL_SHARE_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString(),
      });
    } else if (allOk || (anyOk && attempts >= MAX_ATTEMPTS)) {
      summary.posted += 1;
      await finishScheduledPost(post.id, {
        status: "posted",
        results,
        error: errors.length ? errors.join(" ") : null,
        attempts,
        nextAttemptAt: null,
        clearVideo: true,
      });
      if (post.videoPathname) await del(post.videoPathname).catch(() => undefined);
      if (post.thumbnailPathname) await del(post.thumbnailPathname).catch(() => undefined);
    } else {
      summary.failed += 1;
      const retryAt = attempts < MAX_ATTEMPTS
        ? new Date(Date.now() + attempts * 2 * 60 * 1000).toISOString()
        : null;
      await finishScheduledPost(post.id, {
        status: "failed",
        results,
        error: errors.join(" ") || "Publishing failed.",
        attempts,
        nextAttemptAt: retryAt,
      });
    }
  }
  await recordSchedulerRun(JSON.stringify(summary));
  return summary;
}
