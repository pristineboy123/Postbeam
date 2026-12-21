"use client";

/**
 * usePosts.ts — a small React "hook" for reading posts.
 *
 * A hook is a reusable function that gives a component some
 * behaviour. This one:
 *   1. loads posts from localStorage when the page opens, and
 *   2. reloads them whenever another part of the app saves a change
 *      (store.ts fires a "pristine-posts-changed" event).
 *
 * Every page that shows posts uses this hook, so they all stay
 * in sync without duplicating code.
 */

import { useEffect, useState } from "react";
import { loadPosts } from "./store";
import type { ScheduledPost } from "./types";

export function usePosts(): ScheduledPost[] {
  // Start empty: the server doesn't know what's in localStorage,
  // so we fill this in after the page loads in the browser.
  const [posts, setPosts] = useState<ScheduledPost[]>([]);

  useEffect(() => {
    const refresh = () => setPosts(loadPosts());
    refresh();
    window.addEventListener("pristine-posts-changed", refresh);
    // Clean up the listener when the component leaves the page.
    return () => window.removeEventListener("pristine-posts-changed", refresh);
  }, []);

  return posts;
}
