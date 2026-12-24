"use client";

export const THUMBNAIL_ACCEPT = "image/jpeg,image/png,image/webp";
export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;

/**
 * Validate + shrink a thumbnail in the browser so it fits every platform:
 * JPEG, longest side at most 1920px, under YouTube's 2MB limit.
 */
export async function processThumbnail(file: File): Promise<File> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Thumbnail must be a JPG, PNG or WebP image.");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("That thumbnail image is too large — pick one under 15MB.");
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("That image could not be read — try a JPG or PNG.");
  const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Thumbnail processing is not available in this browser.");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  for (const quality of [0.92, 0.85, 0.75, 0.65, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (blob && blob.size <= MAX_THUMBNAIL_BYTES) {
      return new File([blob], "thumbnail.jpg", { type: "image/jpeg" });
    }
  }
  throw new Error("That thumbnail could not be shrunk under 2MB — try a smaller image.");
}
