const CACHE_NAME = "aamal-v1";
const ASSETS = ["./", "./index.html", "./admin.html", "./admin.css", "./admin.js", "./data.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("fetch", (e) => {
  e.respondWith(
    caches.match(e.request).then((res) => res || fetch(e.request))
  );
});