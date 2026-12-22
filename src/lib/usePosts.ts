"use client";

import { useEffect, useState } from "react";
import { loadPosts } from "./store";
import type { ScheduledPost } from "./types";

export function usePosts(): ScheduledPost[] {
  const [posts, setPosts] = useState<ScheduledPost[]>([]);

  useEffect(() => {
    const refresh = () => setPosts(loadPosts());
    refresh();
    window.addEventListener("pristine-posts-changed", refresh);
    return () => window.removeEventListener("pristine-posts-changed", refresh);
  }, []);

  return posts;
}
