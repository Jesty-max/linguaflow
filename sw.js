const SHELL_CACHE = "linguaflow-shell-v5";
const DATA_CACHE = "linguaflow-data-v4";
const AUDIO_CACHE = "linguaflow-audio-v1";

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/style.css",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

const DATA_PRECACHE = [
  "./js/app.js",
  "./js/audio.js",
  "./js/grader.js",
  "./js/srs.js",
  "./js/store.js",
  "./js/exercises/generator.js",
  "./js/exercises/satzbau.js",
  "./js/exercises/grammar.js",
  "./content/units.json",
  "./content/a1-u01.json",
  "./content/a1-u02.json",
  "./content/a1-u03.json",
  "./content/a1-u04.json",
  "./content/a1-u05.json",
  "./content/a1-u06.json",
  "./content/a1-u07.json",
  "./content/a1-u08.json",
  "./content/a1-u09.json",
  "./content/a1-u10.json",
  "./content/a1-u11.json",
  "./content/a1-u12.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)),
      caches.open(DATA_CACHE).then((cache) => cache.addAll(DATA_PRECACHE))
    ])
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  const allowed = new Set([SHELL_CACHE, DATA_CACHE, AUDIO_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !allowed.has(k)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw new Error("Offline and not cached");
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes("/audio/")) {
    event.respondWith(cacheFirst(event.request, AUDIO_CACHE));
    return;
  }

  // Network-first for HTML/navigation, CSS, content JSON, and JS modules so UI and code stay in sync
  if (
    event.request.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".css") ||
    url.pathname.includes("/content/") ||
    url.pathname.endsWith(".js")
  ) {
    const cacheTarget =
      url.pathname.includes("/content/") || url.pathname.endsWith(".js")
        ? DATA_CACHE
        : SHELL_CACHE;
    event.respondWith(networkFirst(event.request, cacheTarget));
    return;
  }

  // Versioned cache-first for static icons and manifest
  event.respondWith(cacheFirst(event.request, SHELL_CACHE));
});
