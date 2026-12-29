import { readStoredRange } from "./storage";
import {
  createLinkedInVideoPost,
  finalizeLinkedInVideoUpload,
  initLinkedInVideoUpload,
  uploadLinkedInPart,
  waitForLinkedInVideo,
  type LinkedInConfig,
  type LinkedInConnection,
} from "./linkedin";

/** Read a stored video sliced into exactly the given sizes, in order. */
async function* storedChunksBySizes(
  pathname: string,
  sizes: number[],
): AsyncGenerator<Uint8Array> {
  let offset = 0;
  for (const size of sizes) {
    yield await readStoredRange(pathname, offset, size);
    offset += size;
  }
}

/**
 * Publish a video to the member's LinkedIn personal profile from private
 * storage: initializeUpload -> PUT each instructed byte range ->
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
  for await (const chunk of storedChunksBySizes(input.videoPathname, sizes)) {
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
