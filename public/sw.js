const CACHE_NAME = "loop-v2";
const ASSETS_TO_CACHE = ["/manifest.webmanifest", "/valley.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache.startsWith("loop-") && cache !== CACHE_NAME) {
            return caches.delete(cache);
          }
        }),
      );
    }),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Skip API routes, auth, and development hot reloads
  if (
    event.request.method !== "GET" ||
    (event.request.destination !== "image" &&
      event.request.mode !== "navigate") ||
    url.pathname.startsWith("/api") ||
    url.pathname.startsWith("/_next") ||
    url.pathname.includes("webpack")
  ) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse && event.request.mode !== "navigate") {
        return cachedResponse;
      }

      return fetch(event.request)
        .then((response) => {
          if (
            event.request.mode === "navigate" &&
            response.ok &&
            url.pathname === "/"
          ) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          }
          // Cache album art and images dynamically
          if (event.request.destination === "image" && response.ok) {
            const responseToCache = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return response;
        })
        .catch(() => {
          // Return offline fallback if network fails
          if (event.request.mode === "navigate") {
            return caches.match("/").then((page) => page || Response.error());
          }
          return Response.error();
        });
    }),
  );
});
