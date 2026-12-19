const SHELL_CACHE = "aamal-shell-v48";
const AUDIO_CACHE = "aamal-audio-v1";
const APP_SHELL = ["./", "./index.html", "./manifest.json", "./icon.svg", "./data.js", "./readings-rajab.js", "./readings-shaban.js", "./readings-ramadan.js"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key !== SHELL_CACHE && key !== AUDIO_CACHE)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Refresh the official Hijri date from the network, keeping the last good copy for offline use.
  if (url.pathname.endsWith("/hijri-date.json")) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response && response.ok) {
          await cache.put("./hijri-date.json", response.clone());
          return response;
        }
        throw new Error("Official date request failed");
      } catch (error) {
        return (await cache.match("./hijri-date.json")) || Response.error();
      }
    })());
    return;
  }

  // Keep audio that the user plays or downloads, so it remains available offline.
  if (url.pathname.includes("/audio/")) {
    event.respondWith((async () => {
      const cache = await caches.open(AUDIO_CACHE);
      try {
        const response = await fetch(request);
        if (response && response.status === 200) {
          try { await cache.put(request, response.clone()); } catch (cacheError) {}
        }
        return response;
      } catch (error) {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  // Serve the app shell from cache when the network is unavailable.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const cache = await caches.open(SHELL_CACHE);
        if (response && response.ok) await cache.put("./index.html", response.clone());
        return response;
      } catch (error) {
        return (await caches.match("./index.html")) || Response.error();
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response && response.ok && url.pathname.includes("/aamal-rajab-shaban-ramadan/")) {
        const copy = response.clone();
        caches.open(SHELL_CACHE).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
