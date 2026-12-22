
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
