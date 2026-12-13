import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

const CACHE_VERSION = 'v1';
export const OCR_CACHE_NAME = `medibridge-ocr-${CACHE_VERSION}`;
export const FONTS_CACHE_NAME = `medibridge-fonts-${CACHE_VERSION}`;
export const RUNTIME_CACHES = [OCR_CACHE_NAME, FONTS_CACHE_NAME, `medibridge-pages-${CACHE_VERSION}`];

// Do not cache responses containing Set-Cookie, Authorization headers, or private/no-store directives.
const privacySafeCachePlugin = {
  cacheWillUpdate: async ({ request, response }) => {
    if (!response || !response.ok) return null;
    if (request.headers?.has('authorization')) return null;
    if (response.headers?.has('set-cookie')) return null;
    const cc = (response.headers?.get('cache-control') || '').toLowerCase();
    if (cc.includes('no-store') || cc.includes('private')) return null;
    return response;
  },
};

const NEVER_CACHE_PATH_SEGMENTS = ['/api', '/photos', '/documents', '/receipt', '/labels', '/uploads'];
const BLOCKED_EXTERNAL_HOSTS = [
  'tile.openstreetmap.org',
  'nominatim.openstreetmap.org',
  'maps.googleapis.com',
  'maps.gstatic.com',
  'basemaps.cartocdn.com',
];

function isBlockedForCaching(url, request) {
  if (!request || request.method !== 'GET') return true;
  if (request.headers?.has('authorization')) return true;
  if (BLOCKED_EXTERNAL_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
    return true;
  }
  if (url.origin === self.location.origin) {
    return NEVER_CACHE_PATH_SEGMENTS.some((seg) => url.pathname.includes(seg));
  }
  return false;
}

cleanupOutdatedCaches();

// Precache built app shell and hashed static assets injected by vite-plugin-pwa.
precacheAndRoute(self.__WB_MANIFEST || []);

// Runtime CacheFirst (bounded + expiring) for self-hosted Tesseract /ocr/* assets.
registerRoute(
  ({ url, request }) =>
    url.origin === self.location.origin &&
    url.pathname.startsWith('/ocr/') &&
    !isBlockedForCaching(url, request),
  new CacheFirst({
    cacheName: OCR_CACHE_NAME,
    plugins: [
      privacySafeCachePlugin,
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 35,
        maxAgeSeconds: 30 * 24 * 60 * 60,
        purgeOnQuotaError: true,
      }),
    ],
  })
);

// Runtime CacheFirst for font files (.woff, .woff2, Google Fonts styles/glyphs if requested).
registerRoute(
  ({ url, request }) =>
    !isBlockedForCaching(url, request) &&
    (request.destination === 'font' ||
      /\.(?:woff2?|ttf|otf)(?:\?.*)?$/i.test(url.pathname) ||
      url.hostname === 'fonts.gstatic.com' ||
      url.hostname === 'fonts.googleapis.com'),
  new CacheFirst({
    cacheName: FONTS_CACHE_NAME,
    plugins: [
      privacySafeCachePlugin,
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 30,
        maxAgeSeconds: 90 * 24 * 60 * 60,
        purgeOnQuotaError: true,
      }),
    ],
  })
);

// Navigation fallback to precached app shell for SPA routes, excluding API, SW, manifest, OCR, and files with extensions.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [
      /^\/api(?:\/|$)/,
      /^\/sw\.js$/,
      /^\/ocr-sw\.js$/,
      /^\/manifest(?:\.webmanifest|\.json)?$/,
      /^\/ocr(?:\/|$)/,
      /\/[^/?]+\.[^/]+$/,
    ],
  })
);

// Explicit activate claim: takes over only after user confirms prompt or initial clean install has no active controller.
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const type = event?.data?.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (type === 'CLEAR_RUNTIME_CACHES') {
    event.waitUntil(
      (async () => {
        const names = await caches.keys();
        await Promise.all(
          names
            .filter((name) => !name.startsWith('workbox-precache'))
            .map((name) => caches.delete(name))
        );
        if (event.ports?.[0]) {
          event.ports[0].postMessage({ cleared: true });
        }
      })()
    );
  }
});

// =========================================================================
// PART 3 PUSH HANDLERS HOOK
// Web Push (`push`) and notification click (`notificationclick`) handlers
// will be attached below in Part 3 without changing precache/navigation rules.
// =========================================================================
