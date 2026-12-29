// Stored-video path encoding. R2 objects are recorded in the database
// with an "r2:" prefix; legacy Vercel Blob pathnames have no prefix, so
// videos stored before the R2 migration (including pending Facebook
// manual-share packages) keep working from Blob untouched.
export type StorageProvider = "r2" | "blob";

export function parseStoredPath(stored: string): { provider: StorageProvider; key: string } {
  if (stored.startsWith("r2:")) return { provider: "r2", key: stored.slice(3) };
  return { provider: "blob", key: stored };
}

export function encodeStoredPath(provider: StorageProvider, key: string): string {
  return provider === "r2" ? `r2:${key}` : key;
}

/** True when the stored path belongs to this member's upload folder. */
export function ownsStoredPath(stored: string | null | undefined, memberId: string): boolean {
  if (!stored || !memberId) return false;
  return parseStoredPath(stored).key.startsWith(`scheduled/${memberId}/`);
}

export function isThumbnailStoredPath(stored: string | null | undefined, memberId: string): boolean {
  if (!stored || !memberId) return false;
  return parseStoredPath(stored).key.startsWith(`scheduled/${memberId}/thumb-`);
}

export const MULTIPART_PART_BYTES = 16 * 1024 * 1024;
export const MULTIPART_THRESHOLD_BYTES = 16 * 1024 * 1024;

export interface UploadPartPlan {
  partNumber: number;
  offset: number;
  size: number;
}

/** Plan multipart parts: 16MB parts (S3 minimum is 5MB), last part is the remainder. */
export function planUploadParts(fileSize: number, partBytes = MULTIPART_PART_BYTES): UploadPartPlan[] {
  if (!Number.isFinite(fileSize) || fileSize <= 0) return [];
  const parts: UploadPartPlan[] = [];
  let offset = 0;
  let partNumber = 1;
  while (offset < fileSize) {
    const size = Math.min(partBytes, fileSize - offset);
    parts.push({ partNumber, offset, size });
    offset += size;
    partNumber += 1;
  }
  return parts;
}
