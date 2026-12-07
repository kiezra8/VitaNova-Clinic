// VitaNova Clinic Service Worker v2
const CACHE_NAME = 'vitanova-app-shell-v2';
const IMAGE_CACHE = 'vitanova-images-v1';
const IMAGE_HOSTS = ['images.unsplash.com', 'skthogttabcvfvhqujra.supabase.co', 'i.pinimg.com'];
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/logo-emblem.png',
  '/favicon.svg'
];

// Installation: Pre-cache App Shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[VitaNova SW] Pre-caching offline app shell');
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[VitaNova SW] Pre-cache non-fatal error:', err);
      });
    })
  );
  self.skipWaiting();
});

// Activation: Clean up stale caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== IMAGE_CACHE) {
            console.log('[VitaNova SW] Removing old cache:', key);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch strategy
// - Pages: network first, cached index.html when offline.
// - Our own JS/CSS/images: cache first.
// - Photos from Unsplash / Supabase Storage: served from cache instantly, refreshed in the background.
// - Everything else (API calls, maps, JSON settings): not touched.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const cachedIndex = await cache.match('/index.html');
        return cachedIndex || new Response('Offline - VitaNova Clinic', { headers: { 'Content-Type': 'text/html' } });
      })
    );
    return;
  }

  const isPhoto =
    request.destination === 'image' &&
    IMAGE_HOSTS.includes(url.hostname) &&
    (url.hostname !== 'skthogttabcvfvhqujra.supabase.co' || url.pathname.startsWith('/storage/'));

  if (isPhoto) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
            return res;
          })
          .catch(() => cached || Response.error());
        return cached || network;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (/\.(js|css|svg|png|jpg|jpeg|webp|ico|woff2)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request)
            .then((res) => {
              if (res && res.status === 200 && res.type === 'basic') {
                const copy = res.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
              }
              return res;
            })
            .catch(() => Response.error())
      )
    );
  }
});

// Background Sync Event (when supported by browser)
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-vitanova-outbox') {
    event.waitUntil(
      self.clients.matchAll().then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'TRIGGER_BACKGROUND_SYNC' });
        });
      })
    );
  }
});
