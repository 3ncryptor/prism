/*
 * Shows a Prism page instead of the browser's error page when there is no internet.
 * It never saves pages or answers from the API: they hold personal data, and an old result would mislead.
 */
const CACHE = "prism-offline-1";
const OFFLINE_FILES = ["/offline.html", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(OFFLINE_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)))),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline.html")));
  } else if (new URL(request.url).pathname === "/icons/icon-192.png") {
    event.respondWith(caches.match(request).then((saved) => saved ?? fetch(request)));
  }
});
