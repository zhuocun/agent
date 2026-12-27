// Bump on each deploy so old caches are evicted on activate.
const VERSION = "v7";
const SHELL_CACHE = `olune-shell-${VERSION}`;
const RUNTIME_CACHE = `olune-runtime-${VERSION}`;
// Hashed `/_next/static` chunks change every deploy, so an uncapped runtime
// cache grows forever on a long-lived install. Keep the newest entries only.
const RUNTIME_MAX_ENTRIES = 150;

// The minimal shell. Pages and chunks are added on the fly via the runtime
// cache — pre-caching the App Router HTML by URL is brittle because the
// document URL is the route, not a stable file.
const SHELL_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/splash-1170x2532-light.png",
  "/splash-1170x2532-dark.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(precacheShell());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isApiRequest(url) {
  return url.pathname.startsWith("/api/");
}

function isHashedStatic(url) {
  return url.pathname.startsWith("/_next/static/");
}

function isStaticAsset(url) {
  // Next.js build output + public/ static files.
  return (
    isHashedStatic(url) ||
    /\.(?:js|css|woff2?|ttf|png|jpg|jpeg|gif|webp|svg|ico)$/.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Streaming chat surface — never cache. Let the network handle it; if
  // offline, surface the network error so the UI's retry path runs.
  if (isApiRequest(url)) {
    return;
  }

  // Hashed build output is immutable, so cache-first is safe across deploys.
  if (isHashedStatic(url)) {
    event.respondWith(cacheFirst(event, RUNTIME_CACHE));
    return;
  }

  // Unhashed public files (`/glass.css`, icons) can change on deploy. Prefer
  // the network while online so a new HTML document cannot mix with stale JS.
  if (isStaticAsset(url)) {
    event.respondWith(networkFirstAsset(req));
    return;
  }

  // Documents (navigations): network-first with a shell fallback so an offline
  // launch can still paint chrome.
  if (req.mode === "navigate") {
    event.respondWith(networkFirstDocument(req));
  }
});

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  // Use individual adds so a single 404 doesn't poison the whole install.
  await Promise.all(
    SHELL_ASSETS.map((url) => cache.add(url).catch(() => undefined)),
  );
  // First-load scripts are requested before the worker controls the page, so
  // cache the hashed assets named by `/` during install. One online visit is
  // then enough for an offline reload.
  const home = await cache.match("/");
  if (!home) return;
  const html = await home.clone().text();
  const runtime = await caches.open(RUNTIME_CACHE);
  const urls = new Set();
  for (const match of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)) {
    urls.add(match[1]);
  }
  await Promise.all(
    [...urls].map((url) => runtime.add(url).catch(() => undefined)),
  );
}

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  // `keys()` returns insertion order, so the oldest entries go first.
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - maxEntries)).map((k) => cache.delete(k)),
  );
}

async function cacheFirst(event, cacheName) {
  const req = event.request;
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) {
    // Re-insert so trimming evicts least-recently-used, not oldest.
    event.waitUntil(cache.delete(req).then(() => cache.put(req, hit.clone())));
    return hit;
  }
  const res = await fetch(req);
  if (res.ok) {
    event.waitUntil(
      cache
        .put(req, res.clone())
        .then(() => trimCache(cache, RUNTIME_MAX_ENTRIES)),
    );
  }
  return res;
}

async function networkFirstAsset(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) {
      await cache.put(req, res.clone());
      await trimCache(cache, RUNTIME_MAX_ENTRIES);
    }
    return res;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    throw err;
  }
}

async function networkFirstDocument(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    const shell = await cache.match("/");
    if (shell) return shell;
    throw err;
  }
}
