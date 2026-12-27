const CACHE_NAME = 'tlt-billing-static-v5';
const PRECACHE_URLS = [
  '/icons/icon-192.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const p = url.pathname;
  const isVersionedLogo = p === '/p/logo' && url.searchParams.has('v');
  const isVersionedIcon = p.startsWith('/p/icon/') && url.searchParams.has('v');

  // Never intercept API calls, unversioned /p/ routes, or Vite dev internals
  if (
    p.startsWith('/api/') ||
    (p.startsWith('/p/') && !isVersionedLogo && !isVersionedIcon) ||
    p.startsWith('/@') ||
    p.startsWith('/src/') ||
    p.startsWith('/node_modules/')
  ) {
    return;
  }

  // Network-first for HTML navigations so users always get the latest app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('/')))
    );
    return;
  }

  // Cache-first for static assets & versioned logo/icons (zero background refetch requests)
  if (
    isVersionedLogo ||
    isVersionedIcon ||
    p.startsWith('/icons/') ||
    p.startsWith('/assets/')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        });
      })
    );
  }
});
