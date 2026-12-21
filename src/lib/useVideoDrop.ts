"use client";

/**
 * useVideoDrop.ts — drag-and-drop video files onto an upload area.
 *
 * Used by Create post, Bulk upload and the YouTube test upload.
 * The hook owns the fiddly parts:
 *  - highlighting the drop area while a file is dragged over it
 *    (a counter, so moving over child elements does not flicker)
 *  - stopping the browser from opening the file when it is
 *    dropped anywhere else on the page
 *  - accepting only video files (by MIME type, with a file-name
 *    extension fallback for formats like MOV that some systems
 *    report with an empty type)
 */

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

/** The `accept` value for the matching hidden file inputs. */
export const VIDEO_ACCEPT = `video/*,${VIDEO_EXTENSIONS.join(",")}`;

/** Postbeam's per-video upload limit: 2 GB (2 GiB in bytes). */
export const MAX_VIDEO_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_VIDEO_UPLOAD_LABEL = "2 GB";

export function isVideoFile(file: File): boolean {
  if (file.type.startsWith("video/")) return true;
  const name = file.name.toLowerCase();
  return VIDEO_EXTENSIONS.some((ext) => name.endsWith(ext));
}

interface UseVideoDropOptions {
  /** Called with the video files that were dropped (never empty). */
  onFiles: (files: File[]) => void;
  /** Called when some dropped files were not videos. */
  onInvalid?: (invalidCount: number) => void;
  /** While true, drops are ignored (e.g. during an upload). */
  disabled?: boolean;
}

export function useVideoDrop({
  onFiles,
  onInvalid,
  disabled = false,
}: UseVideoDropOptions) {
  const [isDragging, setIsDragging] = useState(false);
  // Drag enter/leave fire for every child element too; counting
  // entries keeps the highlight steady until the file truly leaves.
  const dragDepth = useRef(0);

  // Keep the latest callbacks without re-binding the window
  // listeners below on every render.
  const callbacks = useRef({ onFiles, onInvalid, disabled });
  useEffect(() => {
    callbacks.current = { onFiles, onInvalid, disabled };
  });

  // A file dropped outside the upload area would otherwise make
  // the browser navigate to / open that file, losing the form.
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
      // preventDefault here is what allows the drop to happen.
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
