"use client";

/**
 * PosterVideo — muted looping video for landing poster cards.
 * The mp4 files have NO audio track at all, and the element is
 * muted too, so voice/sound can never play.
 * Respects prefers-reduced-motion and pauses off-screen.
 */
import { useEffect, useRef } from "react";

export default function PosterVideo({
  src,
  poster,
  title,
}: {
  src: string;
  poster: string;
  title: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      video.pause();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            video.play().catch(() => {});
          } else {
            video.pause();
          }
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      title={title}
      muted
      loop
      playsInline
      preload="metadata"
      disablePictureInPicture
      aria-label={title}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}
