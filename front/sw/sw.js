/* Leebrus service worker.
 *
 * What it caches (nothing personal):
 *   - the app shell: index.html, hashed JS/CSS, icons, manifest (precached per build);
 *   - GET /api/v1/buses/stops without a query (public stop list), stale-while-revalidate.
 * What it never touches: /api/v1/auth/*, /api/v1/librus/* (student data) and bus
 * departures (must be live). Those requests go straight to the network.
 *
 * VERSION and PRECACHE below are filled in at build time by vite.config.js.
 */
const VERSION = "__VERSION__";
const SHELL = `mt-shell-${VERSION}`;
const RUNTIME = "mt-public-v1";
const PRECACHE = __PRECACHE__;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mt-shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isPublicStopList(url) {
  return url.pathname === "/api/v1/buses/stops" && !url.searchParams.get("q");
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => cached || Response.error());
  return cached || network;
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") {
    const cache = await caches.open(SHELL);
    cache.put(request, res.clone());
  }
  return res;
}

async function navigation(request) {
  try {
    return await fetch(request);
  } catch {
    // Offline: the SPA shell renders and shows "no connection" for live data.
    return (await caches.match("/index.html")) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/")) {
    if (isPublicStopList(url)) event.respondWith(staleWhileRevalidate(request));
    return; // everything else under /api: network only, never cached
  }
  if (request.mode === "navigate") {
    event.respondWith(navigation(request));
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/") || PRECACHE.includes(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});
