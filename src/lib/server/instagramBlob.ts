import { get, issueSignedToken, presignUrl } from "@vercel/blob";
import {
  createInstagramReelsContainer,
  createInstagramReelsContainerFromUrl,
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
 * Publish a Reel from private Blob storage. Preferred path: presign a
 * 2-hour GET URL and let Meta fetch + process asynchronously via
 * video_url (rupload processes during the request and fails longer
 * Reels with "Request processing failed"). Falls back to the streamed
 * rupload only if presigning itself fails. One fresh-container retry
 * on a processing ERROR (nothing is published yet, so no duplicate).
 */
export async function publishInstagramFromBlob(
  conn: InstagramConnection,
  caption: string,
  videoPathname: string,
  fileSize: number,
): Promise<{ mediaId: string; permalink: string | null; username: string | null }> {
  let videoUrl: string | null = null;
  try {
    const validUntil = Date.now() + 2 * 60 * 60 * 1000;
    const signed = await issueSignedToken({
      pathname: videoPathname,
      operations: ["get"],
      validUntil,
    });
    const presigned = await presignUrl(signed, {
      operation: "get",
      pathname: videoPathname,
      validUntil,
      access: "private",
    });
    videoUrl = presigned.presignedUrl;
  } catch (e) {
    console.error("[instagram] presign failed, falling back to rupload:", e instanceof Error ? e.message : e);
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      let containerId: string;
      if (videoUrl) {
        ({ containerId } = await createInstagramReelsContainerFromUrl(
          conn.user.id, conn.accessToken, caption, videoUrl,
        ));
      } else {
        const session = await createInstagramReelsContainer(
          conn.user.id, conn.accessToken, caption,
        );
        containerId = session.containerId;
        await uploadInstagramFromSource(session.uploadUrl, conn.accessToken, fileSize, (offset) =>
          openBlobStream(videoPathname, offset),
        );
      }
      await waitForInstagramContainer(containerId, conn.accessToken);
      const { mediaId, permalink } = await publishInstagramContainer(
        conn.user.id, conn.accessToken, containerId,
      );
      return { mediaId, permalink, username: conn.user.username };
    } catch (e) {
      lastError = e;
      const msg = e instanceof Error ? e.message : "";
      // Retry once with a fresh container on Meta processing failure.
      if (attempt === 0 && /could not process|Request processing failed/i.test(msg)) {
        console.error("[instagram] retrying with fresh container after:", msg);
        continue;
      }
      throw e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Instagram publish failed.");
}
