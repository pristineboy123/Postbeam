/**
 * PlatformIcon.tsx — the real logo of one platform.
 *
 * Pristine supplied the official logo images; they live in
 * public/platforms/ (youtube.png, tiktok.png, instagram.png,
 * facebook.png, x.png, linkedin.png), 256px so the site stays fast.
 *
 * Use this everywhere a platform is shown, instead of a
 * coloured letter tile. `size` is the height in pixels;
 * YouTube's logo is wide, so it gets a wider box.
 */

import Image from "next/image";
import { platformInfo, type PlatformId } from "@/lib/types";

export default function PlatformIcon({
  id,
  size = 24,
  className = "",
}: {
  id: PlatformId;
  /** Height of the logo in pixels. */
  size?: number;
  className?: string;
}) {
  const info = platformInfo(id);
  // YouTube's play-button logo is wider than it is tall.
  const width = id === "youtube" ? Math.round(size * 1.45) : size;

  return (
    <Image
      src={info.logo}
      alt={`${info.name} logo`}
      width={width}
      height={size}
      style={{ width, height: size }}
      // TikTok and X logos are black squares — a faint ring stops them
      // disappearing on dark backgrounds. The others are already
      // rounded/circular shapes, so no extra rounding needed.
      className={`shrink-0 object-contain ${
        id === "tiktok" || id === "x"
          ? "rounded-[22%] ring-1 ring-zinc-900/15 dark:ring-white/25"
          : ""
      } ${className}`}
    />
  );
}
