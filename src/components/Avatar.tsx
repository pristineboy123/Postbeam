"use client";

/**
 * Avatar.tsx — a member's profile picture.
 *
 * Every new member starts with the red Postbeam "P" as their
 * profile picture. Google sign-in passes the member's Google
 * photo as `src` when they have one. If that photo fails to
 * load for any reason (Google blocks some hotlinked photos),
 * this falls back to the Postbeam P — never a broken-image
 * icon or spilled alt text.
 */

import { useState } from "react";
import Image from "next/image";

/** The default profile picture for every new member. */
export const DEFAULT_AVATAR = "/postbeam-logo.jpg";

export default function Avatar({
  src,
  name = "Postbeam member",
  size = 40,
  className = "",
}: {
  /** The member's own photo URL, if they have one. */
  src?: string | null;
  name?: string;
  size?: number;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showCustom =
    !!src &&
    src !== failedSrc &&
    (src.startsWith("data:") || /^https?:\/\//.test(src));

  if (showCustom) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        title={name}
        width={size}
        height={size}
        // Google profile photos often 403 when the page sends a
        // referrer; no-referrer lets them load.
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(src)}
        className={`shrink-0 rounded-full bg-black object-cover ring-2 ring-red-600/40 ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <Image
      src={DEFAULT_AVATAR}
      alt=""
      title={name}
      width={size}
      height={size}
      className={`shrink-0 rounded-full bg-black object-cover ring-2 ring-red-600/40 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
