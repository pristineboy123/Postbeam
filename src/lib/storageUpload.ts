"use client";

import { upload } from "@vercel/blob/client";
import { planUploadParts } from "./storagePath";

/**
 * Upload a file to Postbeam private storage.
 * When Cloudflare R2 is configured server-side, the browser uploads
 * directly to R2: multipart with parallel parts, per-part retry and
 * progress for large videos; single presigned PUT for small files.
 * Until R2 keys exist, falls back to Vercel Blob exactly as before.
 * Returns the stored pathname to record in the database
 * ("r2:scheduled/..." for R2, plain pathname for Blob).
 */
export async function uploadToStorage(input: {
  pathname: string;
  file: File;
  contentType: string;
  onProgress?: (percentage: number) => void;
}): Promise<{ pathname: string }> {
  const initRes = await fetch("/api/posts/upload/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pathname: input.pathname,
      contentType: input.contentType,
      fileSize: input.file.size,
    }),
  });
  const init = (await initRes.json().catch(() => ({}))) as {
    provider?: "r2" | "blob";
    mode?: "multipart" | "single";
    pathname?: string;
    uploadId?: string;
    partSize?: number;
    partUrls?: string[];
    putUrl?: string;
    error?: string;
  };
  if (!initRes.ok) throw new Error(init.error ?? "Upload could not start. Please try again.");

  if (init.provider !== "r2" || !init.pathname) {
    const blob = await upload(input.pathname, input.file, {
      access: "private",
      handleUploadUrl: "/api/posts/upload",
      multipart: input.file.size > 8 * 1024 * 1024,
      contentType: input.contentType,
      onUploadProgress: ({ percentage }) => input.onProgress?.(percentage),
    });
    return { pathname: blob.pathname };
  }

  const storedPathname = init.pathname;
  try {
    if (init.mode === "single" && init.putUrl) {
      await putWithProgress(init.putUrl, input.file, (loaded) =>
        input.onProgress?.((loaded / input.file.size) * 100),
      );
      input.onProgress?.(100);
      return { pathname: storedPathname };
    }
    if (init.mode !== "multipart" || !init.uploadId || !init.partUrls?.length) {
      throw new Error("Upload could not start. Please try again.");
    }
    const parts = planUploadParts(input.file.size, init.partSize);
    if (parts.length !== init.partUrls.length) {
      throw new Error("Upload could not start. Please try again.");
    }
    const loadedByPart = new Array<number>(parts.length).fill(0);
    const report = () => {
      const loaded = loadedByPart.reduce((s, n) => s + n, 0);
      input.onProgress?.(Math.min(100, (loaded / input.file.size) * 100));
    };
    const completed: Array<{ partNumber: number; etag: string }> = [];
    let nextIndex = 0;
    const worker = async () => {
      for (;;) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= parts.length) return;
        const part = parts[index];
        const chunk = input.file.slice(part.offset, part.offset + part.size);
        let lastError: unknown = null;
        for (let attempt = 1; attempt <= 4; attempt += 1) {
          try {
            const etag = await putWithProgress(init.partUrls![index], chunk, (loaded) => {
              loadedByPart[index] = loaded;
              report();
            });
            if (!etag) throw new Error("Storage did not confirm an upload part.");
            loadedByPart[index] = part.size;
            report();
            completed.push({ partNumber: part.partNumber, etag });
            lastError = null;
            break;
          } catch (e) {
            lastError = e;
            loadedByPart[index] = 0;
            report();
            if (attempt < 4) await new Promise((r) => setTimeout(r, attempt * 2000));
          }
        }
        if (lastError) throw lastError;
      }
    };
    // 4 parallel parts: fast on good connections, gentle on phone data.
    await Promise.all(Array.from({ length: Math.min(4, parts.length) }, () => worker()));

    const completeRes = await fetch("/api/posts/upload/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pathname: storedPathname, uploadId: init.uploadId, parts: completed }),
    });
    const complete = (await completeRes.json().catch(() => ({}))) as { error?: string };
    if (!completeRes.ok) throw new Error(complete.error ?? "Upload could not finish. Please try again.");
    input.onProgress?.(100);
    return { pathname: storedPathname };
  } catch (e) {
    if (init.uploadId) {
      await fetch("/api/posts/upload/abort", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pathname: storedPathname, uploadId: init.uploadId }),
      }).catch(() => undefined);
    }
    throw e instanceof Error ? e : new Error("Upload failed. Please try again.");
  }
}

function putWithProgress(
  url: string,
  body: Blob,
  onLoaded: (loaded: number) => void,
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onLoaded(event.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.getResponseHeader("ETag"));
      } else {
        reject(new Error(`Upload part failed (${xhr.status}). Check your connection and try again.`));
      }
    };
    xhr.onerror = () => reject(new Error("Upload connection dropped. Check your connection and try again."));
    xhr.send(body);
  });
}
