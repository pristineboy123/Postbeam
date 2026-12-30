"use client";

import { useEffect, useState } from "react";
import { loadPosts } from "./store";
import { postsPollDelayMs } from "./polling";
import type { ScheduledPost } from "./types";

let serverCache: ScheduledPost[] = [];
let inFlight: Promise<ScheduledPost[]> | null = null;

async function fetchServerPosts(): Promise<ScheduledPost[]> {
  // Several components on a page use this hook; share one request.
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const res = await fetch("/api/posts", { cache: "no-store" });
      if (!res.ok) return serverCache;
      const data = (await res.json().catch(() => ({}))) as { posts?: ScheduledPost[] };
      if (Array.isArray(data.posts)) serverCache = data.posts;
    } catch {
      // keep last known server posts
    }
    return serverCache;
  })();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

export function usePosts(): ScheduledPost[] {
  const [posts, setPosts] = useState<ScheduledPost[]>([]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const merge = (server: ScheduledPost[]) => {
      if (cancelled) return;
      const serverIds = new Set(server.map((p) => p.id));
      // Server posts are authoritative; local list keeps drafts and Post-now records.
      const local = loadPosts()
        .filter((p) => !serverIds.has(p.id))
        .map((p) =>
          p.status === "scheduled"
            ? {
                ...p,
                status: "failed" as const,
                publishError:
                  "This was scheduled in the old browser-only version, so it never uploaded. Create it again to schedule it for real.",
              }
            : p,
        );
      setPosts([...server, ...local]);
    };
    const scheduleNext = () => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      // 60s only around a due/publishing post; 5 min when idle. This
      // saves Vercel CPU + Neon transfer on every open app page, while
      // the server-side scheduler ping still fires due posts on time.
      timer = setTimeout(() => {
        if (document.visibilityState === "visible") refresh();
        else scheduleNext();
      }, postsPollDelayMs(serverCache));
    };
    const refresh = () => {
      merge(serverCache);
      void fetchServerPosts().then((server) => {
        merge(server);
        scheduleNext();
      });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    window.addEventListener("pristine-posts-changed", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("pristine-posts-changed", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return posts;
}
