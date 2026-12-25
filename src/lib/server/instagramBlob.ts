import { get } from "@vercel/blob";
import {
  createInstagramReelsContainer,
  publishInstagramContainer,
  uploadInstagramFromSource,
  waitForInstagramContainer,
  type InstagramConnection,
} from "./instagram";

/** Open a private blob as a stream starting exactly at `offset`. */
async function openBlobStream(
  pathname: string,
  offset: number,
): Promise<ReadableStream<Uint8Array>> {
  const result = await get(pathname, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new Error("The video file could not be found in storage. Please try again.");
  }
  if (offset === 0) return result.stream as ReadableStream<Uint8Array>;
  let toSkip = offset;
  return (result.stream as ReadableStream<Uint8Array>).pipeThrough(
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

/**
 * Publish a Reel from private Blob storage: create the container,
 * stream the whole file to Meta in one rupload POST (resuming at
 * Meta's accepted offset on 412), wait for processing, publish.
 * Works for any file size — no per-chunk POSTs.
 */
export async function publishInstagramFromBlob(
  conn: InstagramConnection,
  caption: string,
  videoPathname: string,
  fileSize: number,
): Promise<{ mediaId: string; permalink: string | null; username: string | null }> {
  const { containerId, uploadUrl } = await createInstagramReelsContainer(
    conn.user.id,
    conn.accessToken,
    caption,
  );
  await uploadInstagramFromSource(uploadUrl, conn.accessToken, fileSize, (offset) =>
    openBlobStream(videoPathname, offset),
  );
  await waitForInstagramContainer(containerId, conn.accessToken);
  const { mediaId, permalink } = await publishInstagramContainer(
    conn.user.id,
    conn.accessToken,
    containerId,
  );
  return { mediaId, permalink, username: conn.user.username };
}
