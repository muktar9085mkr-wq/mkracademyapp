/* MKR Academy Production Service Worker
 * Safe static shell caching across deployments.
 * NEVER caches /api/*, Firebase, Auth tokens, Razorpay, or student/payment IndexedDB.
 */

const SW_VERSION = '__MKR_SW_VERSION__';
const CACHE_NAME = 'mkr-academy-static-' + SW_VERSION;

const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/favicon.ico'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => name.startsWith('mkr-') && name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function shouldBypassCache(url) {
  const href = url.href;
  const pathname = url.pathname;

  // Never intercept cross-origin requests (Firebase, Google APIs, Razorpay, YouTube, Drive)
  if (url.origin !== self.location.origin) return true;

  // Never intercept API, Netlify functions, or Service Worker script itself
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/.netlify/') ||
    pathname === '/sw.js'
  ) {
    return true;
  }

  // Never intercept OAuth / Firebase reserved paths
  if (pathname.startsWith('/__/auth/') || href.includes('firebase')) {
    return true;
  }

  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (shouldBypassCache(url)) return;

  // 1. HTML navigations: NetworkFirst (no-store) so latest Vite asset hashes are always fetched
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' }))
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = (await caches.match('/')) || (await caches.match('/index.html'));
          if (cachedShell) return cachedShell;
          return new Response(
            '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MKR Academy - Offline</title></head><body style="font-family:sans-serif;background:#fafaf9;color:#1c1917;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;"><div><h1 style="font-size:20px;margin-bottom:8px;">MKR Academy</h1><p style="font-size:14px;color:#57534e;margin-bottom:16px;">You appear to be offline. Please check your internet connection and tap Retry.</p><button onclick="window.location.reload()" style="background:#b91c1c;color:#fff;border:none;border-radius:10px;padding:10px 20px;font-weight:700;cursor:pointer;">Retry</button></div></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // 2. Static assets (/assets/* JS/CSS, icons, fonts): NetworkFirst with strict content-type check
  // Prevents stale/HTML-fallback MIME errors on JS chunks after new deployments.
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    /\.(js|mjs|css|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!response || !response.ok) return response;

          const contentType = (response.headers.get('content-type') || '').toLowerCase();
          const isScriptOrStyle = /\.(js|mjs|css)$/i.test(url.pathname);

          // Never cache HTML responses masquerading as JS/CSS bundles
          if (isScriptOrStyle && contentType.includes('text/html')) {
            return response;
          }

          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response('', { status: 504, statusText: 'Gateway Timeout' });
        })
    );
  }
});
