
import Image from "next/image";
import { platformInfo, type PlatformId } from "@/lib/types";

export default function PlatformIcon({
  id,
  size = 24,
  className = "",
}: {
  id: PlatformId;
  size?: number;
  className?: string;
}) {
  const info = platformInfo(id);
  const width = id === "youtube" ? Math.round(size * 1.45) : size;

  if (id === "snapchat") {
    return (
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role="img"
        aria-label="Snapchat logo"
        className={`shrink-0 rounded-[22%] ring-1 ring-zinc-900/15 dark:ring-white/25 ${className}`}
      >
        <rect width="100" height="100" rx="22" fill="#fffc00" />
        <path
          fill="#fff"
          stroke="#000"
          strokeWidth="3"
          strokeLinejoin="round"
          d="M50 14c11 0 19 8 19 20v9c3 1 6 3 6 6 0 4-5 5-8 7 1 3 4 5 4 8 0 2-3 3-6 2-3-1-5 1-8 3-2 2-5 3-7 3s-5-1-7-3c-3-2-5-4-8-3-3 1-6 0-6-2 0-3 3-5 4-8-3-2-8-3-8-7 0-3 3-5 6-6v-9c0-12 8-20 19-20z"
        />
      </svg>
    );
  }

  return (
    <Image
      src={info.logo}
      alt={`${info.name} logo`}
      width={width}
      height={size}
      style={{ width, height: size }}
      className={`shrink-0 object-contain ${
        id === "tiktok" || id === "x"
          ? "rounded-[22%] ring-1 ring-zinc-900/15 dark:ring-white/25"
          : ""
      } ${className}`}
    />
  );
}
