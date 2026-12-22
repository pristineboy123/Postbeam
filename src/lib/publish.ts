/** Real publishing from Create post: YouTube + TikTok.
 * Facebook/Instagram publishing lands after Meta App Review. */
export type PublishProgress = (msg: string) => void;

export async function publishToYouTube(file: File, title: string, caption: string, onProgress: PublishProgress): Promise<string> {
  onProgress("YouTube: starting upload…");
  const initRes = await fetch("/api/youtube/upload", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileSize: file.size, fileType: file.type || "video/*", title, description: caption, tags: "", privacyStatus: "public" }),
  });
  const init = (await initRes.json().catch(() => ({}))) as { started?: boolean; chunkBytes?: number; error?: string };
  if (!initRes.ok || !init.started) throw new Error(init.error ?? "YouTube upload could not start. Connect YouTube in Accounts first.");
  const chunkBytes = init.chunkBytes || 8 * 1024 * 1024;
  let offset = 0;
  while (offset < file.size) {
    const chunk = file.slice(offset, offset + chunkBytes);
    const res = await fetch(`/api/youtube/upload/chunk?offset=${offset}`, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: chunk });
    const data = (await res.json().catch(() => ({}))) as { complete?: boolean; receivedBytes?: number; video?: { url: string }; error?: string };
    if (!res.ok) throw new Error(data.error ?? "YouTube chunk upload failed.");
    if (data.complete && data.video?.url) { onProgress("YouTube: posted ✓"); return data.video.url; }
    offset = Math.max(offset + 1, Math.min(data.receivedBytes ?? offset + chunk.size, file.size));
    onProgress(`YouTube: uploading ${Math.round((offset / file.size) * 100)}%`);
  }
  throw new Error("YouTube upload finished without a video link.");
}

export async function publishToTikTok(file: File, title: string, onProgress: PublishProgress): Promise<void> {
  onProgress("TikTok: starting post…");
  const initRes = await fetch("/api/tiktok/publish", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, fileSize: file.size }),
  });
  const init = (await initRes.json().catch(() => ({}))) as { started?: boolean; chunkBytes?: number; uploadUrl?: string; error?: string };
  if (!initRes.ok || !init.started || !init.uploadUrl) throw new Error(init.error ?? "TikTok post could not start. Connect TikTok in Accounts first.");
  const chunkBytes = init.chunkBytes || 10 * 1024 * 1024;
  let offset = 0;
  while (offset < file.size) {
    const remaining = file.size - offset;
    const chunk = file.slice(offset, offset + (remaining < chunkBytes * 2 ? remaining : chunkBytes));
    // Direct browser -> TikTok (chunk >=5MB exceeds server body limits).
    const res = await fetch(init.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "video/mp4", "Content-Range": `bytes ${offset}-${offset + chunk.size - 1}/${file.size}` }, body: chunk });
    if (!res.ok) throw new Error(`TikTok chunk upload failed (${res.status}).`);
    offset += chunk.size;
    onProgress(`TikTok: uploading ${Math.round((offset / file.size) * 100)}%`);
  }
  onProgress("TikTok: processing…");
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const res = await fetch("/api/tiktok/publish/status", { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { status?: string; failReason?: string | null };
    if (data.status === "PUBLISH_COMPLETE") { onProgress("TikTok: posted ✓ (private until audit)"); return; }
    onProgress(`TikTok: ${data.status ?? "processing"}…`);
    if (data.status === "FAILED") throw new Error(`TikTok processing failed${data.failReason ? `: ${data.failReason}` : ""}.`);
  }
  throw new Error("TikTok is still processing after 2 minutes — check TikTok Inbox/private tab, it may appear shortly.");
}

export async function publishToFacebook(file: File, title: string, caption: string, onProgress: PublishProgress): Promise<string> {
  onProgress("Facebook: starting upload…");
  const initRes = await fetch("/api/meta/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileSize: file.size }) });
  const init = (await initRes.json().catch(() => ({}))) as { started?: boolean; chunkBytes?: number; pageName?: string; error?: string };
  if (!initRes.ok || !init.started) throw new Error(init.error ?? "Facebook upload could not start. Connect Facebook in Accounts first.");
  const chunkBytes = init.chunkBytes || 4 * 1024 * 1024;
  let offset = 0;
  while (offset < file.size) {
    const chunk = file.slice(offset, offset + chunkBytes);
    const res = await fetch(`/api/meta/publish/chunk?offset=${offset}`, { method: "PUT", headers: { "Content-Type": file.type || "video/mp4" }, body: chunk });
    const data = (await res.json().catch(() => ({}))) as { receivedBytes?: number; error?: string };
    if (!res.ok) throw new Error(data.error ?? "Facebook chunk upload failed.");
    offset = Math.max(offset + 1, Math.min(data.receivedBytes ?? offset + chunk.size, file.size));
    onProgress(`Facebook: uploading ${Math.round((offset / file.size) * 100)}%`);
  }
  const finRes = await fetch("/api/meta/publish/finish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, description: caption }) });
  const fin = (await finRes.json().catch(() => ({}))) as { published?: boolean; pageName?: string; error?: string };
  if (!finRes.ok || !fin.published) throw new Error(fin.error ?? "Facebook publish failed.");
  onProgress("Facebook: posted ✓");
  return fin.pageName ?? init.pageName ?? "Facebook Page";
}
