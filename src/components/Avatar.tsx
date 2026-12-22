"use client";

import { useState } from "react";
import Image from "next/image";

export const DEFAULT_AVATAR = "/postbeam-logo.jpg";

export default function Avatar({
  src,
  name = "Postbeam member",
  size = 40,
  className = "",
}: {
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
