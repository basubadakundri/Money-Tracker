// Ledger service worker — v6 (2026-12-29)
// IMPORTANT: bump CACHE_NAME (and the ?v= on style.css in index.html) on every
// code update. If sw.js itself does not change, browsers/iOS see no update and
// the home-screen shortcut keeps running old cached code.
const CACHE_NAME = "ledger-offline-v52-20261231";
const APP_VERSION = "20261231-2";

const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css?v=" + APP_VERSION,
  "./js/sync-core.js?v=" + APP_VERSION,
  "./js/state.js?v=" + APP_VERSION,
  "./js/ui.js?v=" + APP_VERSION,
  "./js/sync.js?v=" + APP_VERSION,
  "./js/lock.js?v=" + APP_VERSION,
  "./js/app.js?v=" + APP_VERSION,
  "./manifest.json",
  "./favicon.png",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png"
];

const EXTERNAL_SHELL = [
  "https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&family=Nunito:wght@500;600;700;800&display=swap",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js"
];

function isCacheableCdn(url) {
  return (
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com" ||
    (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/"))
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // cache:"reload" bypasses the HTTP cache so a new worker never
      // precaches stale HTML/CSS from GitHub Pages' 10-minute cache.
      await Promise.allSettled(
        APP_SHELL.map(async (url) => {
          const response = await fetch(new Request(url, { cache: "reload" }));
          if (response && response.ok) await cache.put(url, response);
        })
      );
      await Promise.allSettled(
        EXTERNAL_SHELL.map(async (url) => {
          const response = await fetch(url, { mode: "cors" });
          if (response.ok) await cache.put(url, response);
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: "window" });
      clients.forEach((client) =>
        client.postMessage({ type: "SW_UPDATED", version: APP_VERSION })
      );
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

// HTML/CSS/JS/manifest: always try the network first (bypassing HTTP cache),
// fall back to cache only when offline. This is what makes an existing
// home-screen shortcut pick up new code on reopen without being re-added.
async function networkFirst(event, request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request, { cache: "no-store" });
    if (response && response.ok) {
      const copy = response.clone();
      event.waitUntil(cache.put(request, copy).catch(() => {}));
      if (request.mode === "navigate") {
        event.waitUntil(cache.put("./index.html", response.clone()).catch(() => {}));
      }
    }
    return response;
  } catch (err) {
    return (
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match("./index.html")) ||
      (await cache.match("./")) ||
      new Response("", { status: 504, statusText: "Offline" })
    );
  }
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === "opaque")) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }
  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;
  return new Response("", { status: 504, statusText: "Offline" });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(event, request));
    return;
  }
  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith("/sw.js")) return; // never cache the worker itself
    if (/\.(?:css|js|json|html)$/.test(url.pathname)) {
      event.respondWith(networkFirst(event, request));
    } else {
      event.respondWith(staleWhileRevalidate(event, request)); // icons/images
    }
    return;
  }
  if (isCacheableCdn(url)) {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});
