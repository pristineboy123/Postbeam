import { get } from "@vercel/blob";
import {
  createLinkedInVideoPost,
  finalizeLinkedInVideoUpload,
  initLinkedInVideoUpload,
  uploadLinkedInPart,
  waitForLinkedInVideo,
  type LinkedInConfig,
  type LinkedInConnection,
} from "./linkedin";

/** Read a private blob sliced into exactly the given sizes, in order. */
async function* blobChunksBySizes(
  pathname: string,
  sizes: number[],
): AsyncGenerator<Uint8Array> {
  const result = await get(pathname, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new Error("The video file could not be found in storage. Please try again.");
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
      throw new Error("The stored video is larger than its recorded size. Please try again.");
    }
    yield buffer;
    index += 1;
  }
  if (index < sizes.length) {
    throw new Error("The stored video is smaller than its recorded size. Please try again.");
  }
}

/**
 * Publish a video to the member's LinkedIn personal profile from private
 * Blob storage: initializeUpload -> PUT each instructed byte range ->
 * finalizeUpload with ETags in order -> poll until AVAILABLE -> create
 * the post. Returns the public post URL (or a published note).
 */
export async function publishLinkedInFromBlob(
  config: LinkedInConfig,
  connection: LinkedInConnection,
  input: { title: string; commentary: string; videoPathname: string; fileSize: number },
): Promise<string> {
  const session = await initLinkedInVideoUpload(config, connection, input.fileSize);
  const sizes = session.instructions.map((i) => i.lastByte - i.firstByte + 1);
  const total = sizes.reduce((sum, n) => sum + n, 0);
  if (total !== input.fileSize) {
    throw new Error("LinkedIn upload plan does not match the video size. Please try again.");
  }
  const uploadedPartIds: string[] = [];
  let index = 0;
  for await (const chunk of blobChunksBySizes(input.videoPathname, sizes)) {
    uploadedPartIds.push(await uploadLinkedInPart(session.instructions[index], chunk));
    index += 1;
  }
  if (index !== session.instructions.length) {
    throw new Error("LinkedIn upload ended early. Please try again.");
  }
  await finalizeLinkedInVideoUpload(config, connection, session, uploadedPartIds);
  await waitForLinkedInVideo(config, connection, session.videoUrn);
  return createLinkedInVideoPost(config, connection, {
    title: input.title,
    commentary: input.commentary,
    videoUrn: session.videoUrn,
  });
}
