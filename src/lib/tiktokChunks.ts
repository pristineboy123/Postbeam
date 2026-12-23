/**
 * Adaptive TikTok FILE_UPLOAD chunking — accepts any file size.
 *
 * TikTok rules:
 * - chunk_size must be between 5MB and 64MB (whole file if smaller).
 * - total_chunk_count = floor(video_size / chunk_size).
 * - Every chunk except the last is exactly chunk_size; the leftover
 *   remainder merges into the final chunk.
 * Sending ceil() chunks (a small final remainder chunk) is rejected
 * with HTTP 416 Range Not Satisfiable.
 *
 * Instead of a fixed chunk size, we derive one from the file size:
 * split the file into near-equal chunks of at most ~10MB each, so
 * chunk_size always divides the file almost exactly, every chunk is
 * >= 5MB (except a whole file smaller than that), the final chunk is
 * only a few bytes larger than the rest, and
 * floor(size / chunk_size) always equals the number of chunks sent.
 */
export const TIKTOK_TARGET_CHUNK_BYTES = 10 * 1024 * 1024;
export const TIKTOK_MIN_CHUNK_BYTES = 5 * 1024 * 1024;
export const TIKTOK_MAX_CHUNK_BYTES = 64 * 1024 * 1024;

export function chooseTikTokChunkBytes(
  fileSize: number,
  targetChunkBytes: number = TIKTOK_TARGET_CHUNK_BYTES,
): number {
  if (!Number.isFinite(fileSize) || fileSize <= 0) return 0;
  if (fileSize <= targetChunkBytes) return fileSize; // single chunk
  const chunkCount = Math.ceil(fileSize / targetChunkBytes);
  const chunkBytes = Math.floor(fileSize / chunkCount);
  // Safety clamps; with the target above these never trigger for real files.
  return Math.min(
    TIKTOK_MAX_CHUNK_BYTES,
    Math.max(TIKTOK_MIN_CHUNK_BYTES, chunkBytes),
  );
}

export function planTikTokChunks(fileSize: number, chunkBytes: number): number[] {
  if (!Number.isFinite(fileSize) || fileSize <= 0) return [];
  const chunk = Math.min(chunkBytes, fileSize);
  const totalChunks = fileSize <= chunk ? 1 : Math.floor(fileSize / chunk);
  const sizes: number[] = [];
  let offset = 0;
  for (let i = 0; i < totalChunks - 1; i += 1) {
    sizes.push(chunk);
    offset += chunk;
  }
  sizes.push(fileSize - offset);
  return sizes;
}

export interface TikTokChunkRange {
  offset: number;
  size: number;
  contentRange: string;
}

export function planTikTokChunkRanges(
  fileSize: number,
  chunkBytes: number,
): TikTokChunkRange[] {
  const ranges: TikTokChunkRange[] = [];
  let offset = 0;
  for (const size of planTikTokChunks(fileSize, chunkBytes)) {
    ranges.push({
      offset,
      size,
      contentRange: `bytes ${offset}-${offset + size - 1}/${fileSize}`,
    });
    offset += size;
  }
  if (offset !== fileSize) {
    throw new Error(
      `TikTok chunk plan covers ${offset} of ${fileSize} bytes.`,
    );
  }
  return ranges;
}
