// WonaHealth Service Worker: offline first.
//
// The whole app (every screen, style and icon) is saved on the phone the first
// time WonaHealth opens, so it starts and works with no internet afterwards.
// New versions download quietly in the background and are used the next time
// the app is opened.

// Filled in by the build (vite.config.ts); left as-is when running the dev server
const BUILD_ID = '__BUILD_ID__';
const PRECACHE = [/*__PRECACHE__*/];

const SHELL_PREFIX = 'wonahealth-shell-';
const SHELL_CACHE = SHELL_PREFIX + BUILD_ID;
const IMAGE_CACHE = 'vitanova-images-v1';
const FONT_CACHE = 'wonahealth-fonts-v1';
const PAGE_CACHE = 'wonahealth-pages-v1';
const KEEP = [SHELL_CACHE, IMAGE_CACHE, FONT_CACHE, PAGE_CACHE];

const IMAGE_HOSTS = ['images.unsplash.com', 'skthogttabcvfvhqujra.supabase.co', 'i.pinimg.com'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const MAX_IMAGES = 400;

const CORE = [
  '/',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/logo-emblem.png',
  '/logo-splash.png',
  '/favicon-48.png',
  '/privacy'
];

// Pages that are their own files (everything else is the app)
const STATIC_PAGES = ['/privacy', '/privacy.html'];

// Install: save the whole app
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      const urls = [...new Set([...CORE, ...PRECACHE])];
      await Promise.allSettled(
        urls.map(async (u) => {
          const res = await fetch(new Request(u, { cache: 'reload' }));
          if (res.ok) await cache.put(u, res);
        })
      );
      // First install: take over straight away. Updates wait until the app is reopened,
      // so a running app never mixes files from two versions.
      const hasOldVersion = (await caches.keys()).some(
        (k) => (k.startsWith(SHELL_PREFIX) || k.startsWith('vitanova-app-shell')) && k !== SHELL_CACHE
      );
      if (!hasOldVersion) self.skipWaiting();
    })()
  );
});

// Activate: remove files from older versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

// The app can ask a waiting update to take over (used when no screen is open yet)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const trimCache = async (name, max) => {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
};

// Saved copy first, then refresh it from the internet in the background
const staleWhileRevalidate = async (cacheName, request, event) => {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
      return res;
    })
    .catch(() => cached || Response.error());
  if (cached) {
    event.waitUntil(network.then(() => undefined, () => undefined));
    return cached;
  }
  return network;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Opening the app (any address): use the saved app, no waiting for the network
  if (request.mode === 'navigate' && url.origin === self.location.origin && !url.pathname.startsWith('/api/')) {
    if (STATIC_PAGES.includes(url.pathname)) {
      event.respondWith(
        fetch(request)
          .then((res) => {
            if (res.ok) caches.open(PAGE_CACHE).then((c) => c.put('/privacy', res.clone()));
            return res;
          })
          .catch(async () => (await caches.match('/privacy')) || Response.error())
      );
      return;
    }
    event.respondWith(
      (async () => {
        const shell = await caches.open(SHELL_CACHE);
        const cached = await shell.match('/');
        if (cached) return cached;
        try {
          return await fetch(request);
        } catch {
          return (
            (await caches.match('/')) ||
            new Response('<h1>WonaHealth</h1><p>Connect to the internet once to set up the app.</p>', {
              headers: { 'Content-Type': 'text/html' }
            })
          );
        }
      })()
    );
    return;
  }

  // Fonts
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(FONT_CACHE, request, event));
    return;
  }

  // Photos and map tiles
  const isPhoto =
    request.destination === 'image' &&
    (IMAGE_HOSTS.includes(url.hostname) || url.hostname.endsWith('tile.openstreetmap.org')) &&
    (url.hostname !== 'skthogttabcvfvhqujra.supabase.co' || url.pathname.startsWith('/storage/'));
  if (isPhoto) {
    event.respondWith(
      staleWhileRevalidate(IMAGE_CACHE, request, event).then((res) => {
        event.waitUntil(trimCache(IMAGE_CACHE, MAX_IMAGES));
        return res;
      })
    );
    return;
  }

  // Everything else from other sites (Supabase data, calls) is left to the app
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Our own files: saved copy first
  if (/\.(js|css|svg|png|jpg|jpeg|webp|ico|woff2?|json|mp3|mp4)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request)
            .then((res) => {
              if (res && res.status === 200 && res.type === 'basic' && !url.pathname.endsWith('.mp4')) {
                const copy = res.clone();
                caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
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
