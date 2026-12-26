// Scope-Isolated Network-First Service Worker with ETag Revalidation & Safe Update Handshake
const CACHE_VERSION = 'v5';

function getCachePrefix() {
  const scopePath = new URL(self.registration.scope).pathname.replace(/\/+$/, '') || '/';
  return `gaitian-ledger:${scopePath}:`;
}

function getCacheName() {
  return `${getCachePrefix()}${CACHE_VERSION}`;
}

const STATIC_ASSETS = [
  './',
  './index.html',
  './book.html',
  './styles.css',
  './local-store.js',
  './app.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(getCacheName()).then((cache) =>
      Promise.all(
        STATIC_ASSETS.map((asset) => {
          const assetUrl = new URL(asset, self.registration.scope).href;
          return fetch(assetUrl, { cache: 'no-cache', credentials: 'same-origin' }).then((resp) => {
            if (!resp || !resp.ok) throw new Error(`Precache failed for ${asset}: ${resp?.status}`);
            return cache.put(assetUrl, resp);
          });
        })
      )
    )
  );
});

self.addEventListener('message', (event) => {
  if (event?.data?.type === 'SKIP_WAITING') {
    const p = self.skipWaiting();
    if (typeof event.waitUntil === 'function') event.waitUntil(p);
  }
});

self.addEventListener('activate', (event) => {
  const prefix = getCachePrefix();
  const activeName = getCacheName();
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => (k.startsWith(prefix) && k !== activeName) || k === 'gaitian-ledger-v1')
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;

  const isNavigation = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  const cacheName = getCacheName();
  // Match canonical URL (ignoring transient query params like ?nocache=1 for fallback cache lookup)
  const cacheKeyUrl = new URL(url.pathname, url.origin).href;

  event.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((resp) => {
        if (!resp || resp.status >= 500) {
          throw new Error(`Upstream error ${resp?.status || 0}`);
        }
        if (resp.ok && resp.type === 'basic') {
          const clone = resp.clone();
          event.waitUntil(
            caches.open(cacheName).then((cache) => cache.put(cacheKeyUrl, clone)).catch(() => {})
          );
        }
        return resp;
      })
      .catch(async () => {
        const cache = await caches.open(cacheName);
        const cached = (await cache.match(req)) || (await cache.match(cacheKeyUrl));
        if (cached) return cached;
        if (isNavigation) {
          const shell = await cache.match(new URL('./index.html', self.registration.scope).href);
          if (shell) return shell;
        }
        return new Response('Offline resource unavailable', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
  );
});
