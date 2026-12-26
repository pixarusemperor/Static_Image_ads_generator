/* SuperAds Service Worker — Offline-First Acceleration (v3)
 * - Cache-first: /templates/*, /_next/static/*, /api/fonts, icons, plate WebP thumbs (?thumb=1 or ?dir=thumbs), plate WebP previews (?preview=1 or ?dir=previews; skips original fallbacks)
 * - Network-first (8s timeout, cache fallback; evicts on 401): GET /api/studio/designs, /api/studio/templates, /api/templates, /api/presets, /api/assets, /api/launched-ads, and HTML navigations
 * - Bypass: mutations (POST/PUT/DELETE/PATCH), full original plates, and dynamic AI/upload endpoints
 */

const CACHE_VERSION = "superads-v3";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const API_CACHE = `${CACHE_VERSION}-api`;

const PRECACHE_URLS = [
  "/",
  "/manifest.json",
  "/templates/thumbnails/1-a.webp",
  "/templates/thumbnails/1-b.webp",
  "/templates/thumbnails/2-a.webp",
  "/templates/thumbnails/3-a.webp",
  "/templates/thumbnails/3-b.webp",
  "/templates/thumbnails/4-a.webp",
  "/templates/thumbnails/5-a.webp",
  "/templates/thumbnails/custom.webp",
  "/templates/thumbnails/hd-red-circle.webp",
  "/templates/thumbnails/hd-breaking-news.webp",
  "/templates/thumbnails/hd-native-alert.webp",
  "/templates/thumbnails/ladbible-237.webp",
];

const NETWORK_FIRST_API_PREFIXES = [
  "/api/studio/designs",
  "/api/studio/templates",
  "/api/templates",
  "/api/presets",
  "/api/assets",
  "/api/launched-ads",
];

function isCacheablePage(res) {
  if (!res || !res.ok || res.redirected) return false;
  try {
    return !res.url || new URL(res.url, self.location.origin).pathname !== "/login";
  } catch {
    return false;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          fetch(new Request(url, { cache: "reload" }))
            .then((res) => (isCacheablePage(res) ? cache.put(url, res) : undefined))
            .catch(() => undefined)
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== API_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

function isPlateThumbOrPreview(url) {
  if (!url.pathname.startsWith("/api/presets/plate/")) return false;
  return (
    url.searchParams.get("thumb") === "1" ||
    url.searchParams.get("preview") === "1" ||
    url.searchParams.get("dir") === "thumbs" ||
    url.searchParams.get("dir") === "previews"
  );
}

function isImmutableFont(url) {
  return url.pathname === "/api/fonts" && Boolean(url.searchParams.get("family"));
}

function isStaticAsset(pathname) {
  if (pathname.startsWith("/api/presets/plate/")) return false;
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/templates/") ||
    pathname.endsWith(".webp") ||
    pathname.endsWith(".woff2") ||
    pathname.endsWith(".woff") ||
    pathname === "/favicon.ico" ||
    pathname === "/manifest.json"
  );
}

function isNetworkFirstApi(pathname) {
  if (pathname.startsWith("/api/presets/plate/")) return false;
  return NETWORK_FIRST_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"));
}

async function cacheFirst(request, event) {
  const cache = await caches.open(STATIC_CACHE);
  const url = new URL(request.url);
  const hit = await cache.match(request, {
    ignoreSearch: url.pathname.startsWith("/templates/thumbnails/"),
  });
  if (hit) return hit;
  try {
    const res = await fetch(request);
    const isOriginalPlateFallback =
      isPlateThumbOrPreview(url) &&
      res.headers &&
      typeof res.headers.get === "function" &&
      res.headers.get("X-Plate-Variant") === "original";
    if (res && res.ok && res.type === "basic" && !isOriginalPlateFallback) {
      event.waitUntil(cache.put(request, res.clone()).catch(() => undefined));
    }
    return res;
  } catch {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function networkFirstApi(request, event) {
  const cache = await caches.open(API_CACHE);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(request, { signal: controller.signal });
    if (res && res.status === 401) {
      event.waitUntil(cache.delete(request).catch(() => undefined));
      return res;
    }
    if (res && res.ok && res.type === "basic") {
      event.waitUntil(cache.put(request, res.clone()).catch(() => undefined));
    }
    return res;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: "offline", cached: false }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function networkFirstNavigation(request, event) {
  const cache = await caches.open(STATIC_CACHE);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(request, { signal: controller.signal });
    if (isCacheablePage(res)) {
      event.waitUntil(cache.put(request, res.clone()).catch(() => undefined));
    }
    return res;
  } catch {
    const cachedPage = (await cache.match(request)) || (await cache.match("/"));
    if (cachedPage) return cachedPage;
    return new Response(
      "<!doctype html><html><body style='font-family:sans-serif;padding:24px;background:#0f172a;color:#f8fafc'><h2>Offline</h2><p>Reconnect briefly once to cache SuperAds Studio for offline editing.</p></body></html>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request, event));
    return;
  }
  if (isPlateThumbOrPreview(url) || isImmutableFont(url) || isStaticAsset(url.pathname)) {
    event.respondWith(cacheFirst(request, event));
    return;
  }
  if (url.pathname.startsWith("/api/presets/plate/")) {
    return;
  }
  if (isNetworkFirstApi(url.pathname)) {
    event.respondWith(networkFirstApi(request, event));
  }
});
