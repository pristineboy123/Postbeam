import { createHmac } from "node:crypto";
import { del, get, issueSignedToken, list, presignUrl } from "@vercel/blob";
import { parseStoredPath } from "../storagePath";

/**
 * Video/thumbnail storage layer.
 *
 * Cloudflare R2 (S3-compatible, free 10GB) is used for new uploads when
 * R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY are set
 * (R2_BUCKET defaults to "postbeam-videos"). Until then — and for every
 * legacy "scheduled/..." pathname without the "r2:" prefix — Vercel Blob
 * is used exactly as before, so existing stored videos keep working.
 *
 * R2 requests are SigV4-signed with node:crypto; no AWS SDK dependency.
 */

export type { R2Config } from "./r2Sign";
import {
  amzDates,
  encodeSegment,
  presignR2Url,
  r2ObjectUrl,
  sha256Hex,
  signingKey,
  type R2Config,
} from "./r2Sign";
export { presignR2Url, r2ObjectUrl };

const clean = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, "") ?? "";

export function getR2Config(): R2Config | null {
  const accountId = clean(process.env.R2_ACCOUNT_ID);
  const accessKeyId = clean(process.env.R2_ACCESS_KEY_ID);
  const secretAccessKey = clean(process.env.R2_SECRET_ACCESS_KEY);
  const bucket = clean(process.env.R2_BUCKET) || "postbeam-videos";
  if (!accountId || !accessKeyId || !secretAccessKey) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

export function r2Configured(): boolean {
  return getR2Config() !== null;
}

/** Header-signed R2 request for server-side operations. */
async function r2Fetch(
  config: R2Config,
  method: string,
  key: string,
  options: {
    query?: Record<string, string>;
    headers?: Record<string, string>;
    body?: string | Buffer;
  } = {},
): Promise<Response> {
  const { amzDate, dateStamp } = amzDates();
  const url = new URL(r2ObjectUrl(config, key));
  const query = options.query ?? {};
  const canonicalQuery = Object.entries(query)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${encodeSegment(k)}=${encodeSegment(v)}`)
    .join("&");
  const payloadHash = sha256Hex(options.body ?? "");
  const headers: Record<string, string> = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...(options.headers ?? {}),
  };
  const signedHeaderNames = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const canonicalHeaders = signedHeaderNames
    .map((name) => `${name}:${String(headers[name] ?? headers[Object.keys(headers).find((h) => h.toLowerCase() === name) ?? name]).trim()}\n`)
    .join("");
  const canonicalRequest = [
    method,
    url.pathname,
    canonicalQuery,
    canonicalHeaders,
    signedHeaderNames.join(";"),
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signature = createHmac("sha256", signingKey(config.secretAccessKey, dateStamp))
    .update(stringToSign)
    .digest("hex");
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaderNames.join(";")}, Signature=${signature}`;
  const target = canonicalQuery ? `${url.origin}${url.pathname}?${canonicalQuery}` : `${url.origin}${url.pathname}`;
  return fetch(target, {
    method,
    headers: { ...headers, Authorization: authorization },
    body: options.body as BodyInit | undefined,
    cache: "no-store",
  });
}

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xmlUnescape = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
const xmlTag = (xml: string, tag: string): string | null => {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? xmlUnescape(m[1]) : null;
};

async function r2Error(res: Response, action: string): Promise<Error> {
  const text = (await res.text().catch(() => "")).slice(0, 400);
  const code = xmlTag(text, "Code");
  const message = xmlTag(text, "Message");
  return new Error(`Storage ${action} failed (${res.status}${code ? ` ${code}` : ""})${message ? `: ${message}` : ""}.`);
}

// ---- Multipart upload (browser -> R2 direct) ----

export async function createR2MultipartUpload(
  config: R2Config,
  key: string,
  contentType: string,
): Promise<string> {
  const res = await r2Fetch(config, "POST", key, {
    query: { uploads: "" },
    headers: { "content-type": contentType },
  });
  if (!res.ok) throw await r2Error(res, "upload start");
  const uploadId = xmlTag(await res.text(), "UploadId");
  if (!uploadId) throw new Error("Storage upload could not start. Please try again.");
  return uploadId;
}

export function presignR2PartUrls(
  config: R2Config,
  key: string,
  uploadId: string,
  partCount: number,
  expiresSeconds = 6 * 3600,
): string[] {
  return Array.from({ length: partCount }, (_, i) =>
    presignR2Url(config, "PUT", key, expiresSeconds, {
      partNumber: String(i + 1),
      uploadId,
    }),
  );
}

export async function completeR2MultipartUpload(
  config: R2Config,
  key: string,
  uploadId: string,
  parts: Array<{ partNumber: number; etag: string }>,
): Promise<void> {
  const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
  const body =
    `<CompleteMultipartUpload>${sorted
      .map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${xmlEscape(p.etag)}</ETag></Part>`)
      .join("")}</CompleteMultipartUpload>`;
  const res = await r2Fetch(config, "POST", key, {
    query: { uploadId },
    headers: { "content-type": "application/xml" },
    body,
  });
  const text = await res.text().catch(() => "");
  // S3 can return HTTP 200 with an <Error> body for CompleteMultipartUpload.
  if (!res.ok || text.includes("<Error>")) {
    const code = xmlTag(text, "Code");
    const message = xmlTag(text, "Message");
    throw new Error(`Storage upload finish failed${code ? ` (${code})` : ""}${message ? `: ${message}` : ""}. Please try again.`);
  }
}

export async function abortR2MultipartUpload(
  config: R2Config,
  key: string,
  uploadId: string,
): Promise<void> {
  await r2Fetch(config, "DELETE", key, { query: { uploadId } }).catch(() => undefined);
}

// ---- Read / presign / delete, provider-aware ----

/** Open a stored object as a stream, optionally from a byte offset (Range). */
export async function openStoredStream(
  storedPath: string,
  offset = 0,
): Promise<ReadableStream<Uint8Array>> {
  const { provider, key } = parseStoredPath(storedPath);
  if (provider === "r2") {
    const config = getR2Config();
    if (!config) throw new Error("Video storage is not configured. Please try again later.");
    const res = await r2Fetch(config, "GET", key, {
      headers: offset > 0 ? { range: `bytes=${offset}-` } : {},
    });
    if (!res.ok || !res.body) throw await r2Error(res, "read");
    return res.body as ReadableStream<Uint8Array>;
  }
  const result = await get(key, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new Error("The video file could not be found in storage. Please try again.");
  }
  const stream = result.stream as ReadableStream<Uint8Array>;
  if (offset === 0) return stream;
  let toSkip = offset;
  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        if (toSkip >= chunk.byteLength) {
          toSkip -= chunk.byteLength;
          return;
        }
        controller.enqueue(toSkip > 0 ? chunk.slice(toSkip) : chunk);
        toSkip = 0;
      },
    }),
  );
}

/** Read an exact byte range (used by publishers; retries transient drops). */
export async function readStoredRange(
  storedPath: string,
  offset: number,
  size: number,
): Promise<Uint8Array> {
  const { provider, key } = parseStoredPath(storedPath);
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      if (provider === "r2") {
        const config = getR2Config();
        if (!config) throw new Error("Video storage is not configured. Please try again later.");
        const res = await r2Fetch(config, "GET", key, {
          headers: { range: `bytes=${offset}-${offset + size - 1}` },
        });
        if (!res.ok) throw await r2Error(res, "read");
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength !== size) {
          throw new Error("The stored video size does not match the scheduled post. Please schedule it again.");
        }
        return bytes;
      }
      // Blob: stream from the offset and take exactly `size` bytes.
      const stream = await openStoredStream(storedPath, offset);
      const reader = stream.getReader();
      const out = new Uint8Array(size);
      let filled = 0;
      while (filled < size) {
        const { done, value } = await reader.read();
        if (done) break;
        const take = Math.min(value.byteLength, size - filled);
        out.set(value.subarray(0, take), filled);
        filled += take;
      }
      await reader.cancel().catch(() => undefined);
      if (filled !== size) {
        throw new Error("The stored video size does not match the scheduled post. Please schedule it again.");
      }
      return out;
    } catch (e) {
      lastError = e;
      if (attempt < 4) await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("The stored video could not be read.");
}

/** Small object (thumbnail) as bytes, or null. */
export async function readStoredBytes(storedPath: string, maxBytes: number): Promise<Uint8Array | null> {
  try {
    const stream = await openStoredStream(storedPath, 0);
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) return null;
    return bytes;
  } catch {
    return null;
  }
}

/** Presigned GET URL (Instagram video_url, manual-share download). */
export async function presignStoredGet(
  storedPath: string,
  expiresSeconds = 2 * 3600,
  downloadFilename?: string,
): Promise<string> {
  const { provider, key } = parseStoredPath(storedPath);
  if (provider === "r2") {
    const config = getR2Config();
    if (!config) throw new Error("Video storage is not configured. Please try again later.");
    const query: Record<string, string> = {};
    if (downloadFilename) {
      query["response-content-disposition"] = `attachment; filename="${downloadFilename}"`;
    }
    return presignR2Url(config, "GET", key, expiresSeconds, query);
  }
  const validUntil = Date.now() + expiresSeconds * 1000;
  const signed = await issueSignedToken({ pathname: key, operations: ["get"], validUntil });
  const presigned = await presignUrl(signed, {
    operation: "get",
    pathname: key,
    validUntil,
    access: "private",
  });
  return presigned.presignedUrl;
}

export async function deleteStored(storedPath: string | null | undefined): Promise<boolean> {
  if (!storedPath) return true;
  const { provider, key } = parseStoredPath(storedPath);
  try {
    if (provider === "r2") {
      const config = getR2Config();
      if (!config) return false;
      const res = await r2Fetch(config, "DELETE", key);
      return res.ok || res.status === 404;
    }
    await del(key);
    return true;
  } catch {
    // Best effort: orphan cleanup is the backstop.
    return false;
  }
}

/** Size of one stored object, or null when it has not landed. */
export async function storedObjectSize(storedPath: string): Promise<number | null> {
  const { provider, key } = parseStoredPath(storedPath);
  if (provider !== "r2") return null;
  const config = getR2Config();
  if (!config) return null;
  const res = await r2Fetch(config, "HEAD", key).catch(() => null);
  if (!res || !res.ok) return null;
  const length = Number(res.headers.get("content-length") ?? NaN);
  return Number.isFinite(length) ? length : null;
}

// ---- Usage + orphan cleanup (owner Admin) ----

export interface StoredObjectInfo {
  storedPath: string;
  size: number;
  uploadedAt: string | null;
}

async function listR2Objects(config: R2Config): Promise<StoredObjectInfo[]> {
  const objects: StoredObjectInfo[] = [];
  let continuationToken: string | undefined;
  for (let page = 0; page < 50; page += 1) {
    const query: Record<string, string> = { "list-type": "2", "max-keys": "1000" };
    if (continuationToken) query["continuation-token"] = continuationToken;
    const res = await r2Fetch(config, "GET", "", { query });
    if (!res.ok) throw await r2Error(res, "list");
    const xml = await res.text();
    for (const block of xml.match(/<Contents>[\s\S]*?<\/Contents>/g) ?? []) {
      const key = xmlTag(block, "Key");
      if (!key) continue;
      objects.push({ storedPath: `r2:${key}`, size: Number(xmlTag(block, "Size") ?? 0), uploadedAt: xmlTag(block, "LastModified") });
    }
    if (xmlTag(xml, "IsTruncated") !== "true") break;
    continuationToken = xmlTag(xml, "NextContinuationToken") ?? undefined;
    if (!continuationToken) break;
  }
  return objects;
}

async function listBlobObjects(): Promise<StoredObjectInfo[]> {
  const objects: StoredObjectInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page += 1) {
    const result = await list({ cursor, limit: 1000 });
    for (const blob of result.blobs) {
      objects.push({
        storedPath: blob.pathname,
        size: blob.size,
        uploadedAt: blob.uploadedAt instanceof Date ? blob.uploadedAt.toISOString() : String(blob.uploadedAt ?? ""),
      });
    }
    if (!result.hasMore || !result.cursor) break;
    cursor = result.cursor;
  }
  return objects;
}

/**
 * List BOTH stores: new R2 uploads and legacy Vercel Blob files. A paused
 * legacy Blob store must not hide R2 usage (or vice versa), so each
 * provider is read independently and failures are reported, not fatal —
 * unless every configured provider failed.
 */
export async function listStoredObjects(): Promise<{
  provider: "r2" | "blob";
  objects: StoredObjectInfo[];
  totalBytes: number;
  providerErrors: string[];
}> {
  const config = getR2Config();
  const providerErrors: string[] = [];
  const objects: StoredObjectInfo[] = [];
  let anyOk = false;
  if (config) {
    try { objects.push(...await listR2Objects(config)); anyOk = true; }
    catch (e) { providerErrors.push(`Cloudflare R2: ${e instanceof Error ? e.message : "list failed"}`); }
  }
  try { objects.push(...await listBlobObjects()); anyOk = true; }
  catch (e) { providerErrors.push(`Vercel Blob: ${e instanceof Error ? e.message : "list failed"}`); }
  if (!anyOk) throw new Error(providerErrors.join(" ") || "Storage could not be read.");
  return {
    provider: config ? "r2" : "blob",
    objects,
    totalBytes: objects.reduce((sum, o) => sum + o.size, 0),
    providerErrors,
  };
}

/** Pure orphan rule (unit-tested): unreferenced scheduled/ staging > age. */
export function selectOrphanedObjects(
  objects: StoredObjectInfo[],
  referenced: Set<string>,
  minAgeHours = 24,
  now = Date.now(),
): StoredObjectInfo[] {
  const minAgeMs = minAgeHours * 3600 * 1000;
  return objects.filter((o) => {
    if (referenced.has(o.storedPath)) return false;
    if (!parseStoredPath(o.storedPath).key.startsWith("scheduled/")) return false;
    const uploaded = o.uploadedAt ? Date.parse(o.uploadedAt) : NaN;
    return Number.isFinite(uploaded) && now - uploaded > minAgeMs;
  });
}

/**
 * Delete objects no live post references and older than `minAgeHours`
 * (staging uploads from abandoned Post-now/schedule attempts), in both
 * R2 and legacy Blob. Referenced objects — scheduled, publishing,
 * retrying, pending manual-share — are never touched.
 */
export async function cleanupOrphanedStorage(
  referenced: Set<string>,
  options: { minAgeHours?: number; dryRun?: boolean } = {},
): Promise<{ provider: string; scanned: number; removed: number; freedBytes: number; dryRun: boolean; providerErrors: string[] }> {
  const { provider, objects, providerErrors } = await listStoredObjects();
  const orphans = selectOrphanedObjects(objects, referenced, options.minAgeHours ?? 24);
  let removed = 0;
  let freedBytes = 0;
  if (options.dryRun) {
    removed = orphans.length;
    freedBytes = orphans.reduce((sum, o) => sum + o.size, 0);
  } else {
    for (const orphan of orphans) {
      if (await deleteStored(orphan.storedPath)) { removed += 1; freedBytes += orphan.size; }
    }
  }
  return { provider, scanned: objects.length, removed, freedBytes, dryRun: Boolean(options.dryRun), providerErrors };
}
