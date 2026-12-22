"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";

const VIDEO_EXTENSIONS = [
  ".mp4",
  ".mov",
  ".m4v",
  ".webm",
  ".mkv",
  ".avi",
  ".mpeg",
  ".mpg",
  ".wmv",
  ".3gp",
];

export const VIDEO_ACCEPT = `video/*,${VIDEO_EXTENSIONS.join(",")}`;

export const MAX_VIDEO_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_VIDEO_UPLOAD_LABEL = "2 GB";

export function isVideoFile(file: File): boolean {
  if (file.type.startsWith("video/")) return true;
  const name = file.name.toLowerCase();
  return VIDEO_EXTENSIONS.some((ext) => name.endsWith(ext));
}

interface UseVideoDropOptions {
  onFiles: (files: File[]) => void;
  onInvalid?: (invalidCount: number) => void;
  disabled?: boolean;
}

export function useVideoDrop({
  onFiles,
  onInvalid,
  disabled = false,
}: UseVideoDropOptions) {
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);

  const callbacks = useRef({ onFiles, onInvalid, disabled });
  useEffect(() => {
    callbacks.current = { onFiles, onInvalid, disabled };
  });

  useEffect(() => {
    const prevent = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
      }
    };
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  function hasFiles(event: DragEvent) {
    return event.dataTransfer.types.includes("Files");
  }

  const dropHandlers = {
    onDragEnter(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      if (!callbacks.current.disabled) setIsDragging(true);
    },
    onDragOver(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = callbacks.current.disabled
        ? "none"
        : "copy";
    },
    onDragLeave(event: DragEvent) {
      if (!hasFiles(event)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setIsDragging(false);
    },
    onDrop(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current = 0;
      setIsDragging(false);
      if (callbacks.current.disabled) return;

      const dropped = Array.from(event.dataTransfer.files);
      const videos = dropped.filter(isVideoFile);
      const invalidCount = dropped.length - videos.length;
      if (invalidCount > 0) callbacks.current.onInvalid?.(invalidCount);
      if (videos.length > 0) callbacks.current.onFiles(videos);
    },
  };

  return { isDragging, dropHandlers };
}
