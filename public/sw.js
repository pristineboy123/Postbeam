/**
 * sw.js — Postbeam's service worker (PWA offline support).
 *
 * A service worker is a small script the browser runs in the
 * background. Ours does one simple, safe job:
 *   - Page visits (navigations): try the network first; if the
 *     member is offline, show the friendly /offline page instead
 *     of the browser's error screen.
 *   - Static files (JS/CSS chunks, images, icons): cache-first,
 *     so repeat visits are fast. Filenames are versioned by
 *     Next.js, so stale files are not a problem.
 * It never caches member data — posts/profile live in
 * localStorage, which already works offline.
 *
 * Registered by src/components/PwaPrompt.tsx, production only.
 */

const CACHE_NAME = "postbeam-v2";
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/postbeam-logo.jpg", "/icons/icon-any-192-v2.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Page visits: network first, offline page as the fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const offline = await cache.match(OFFLINE_URL);
        return offline || Response.error();
      }),
    );
    return;
  }

  // Static assets: cache first, then network (and remember it).
  const isStatic =
    url.pathname.startsWith("/_next/static/") ||
    /\.(?:png|jpe?g|svg|webp|ico|woff2?)$/.test(url.pathname);
  if (isStatic) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
