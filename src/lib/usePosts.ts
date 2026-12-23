"use client";

import { useEffect, useState } from "react";
import { loadPosts } from "./store";
import type { ScheduledPost } from "./types";

let serverCache: ScheduledPost[] = [];

async function fetchServerPosts(): Promise<ScheduledPost[]> {
  try {
    const res = await fetch("/api/posts", { cache: "no-store" });
    if (!res.ok) return serverCache;
    const data = (await res.json().catch(() => ({}))) as { posts?: ScheduledPost[] };
    if (Array.isArray(data.posts)) serverCache = data.posts;
  } catch {
    // keep last known server posts
  }
  return serverCache;
}

export function usePosts(): ScheduledPost[] {
  const [posts, setPosts] = useState<ScheduledPost[]>([]);

  useEffect(() => {
    let cancelled = false;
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
    const refresh = () => {
      merge(serverCache);
      void fetchServerPosts().then(merge);
    };
    refresh();
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("pristine-posts-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("pristine-posts-changed", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return posts;
}
