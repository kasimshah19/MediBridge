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

// Runtime CacheFirst (bounded + expiring) for self-hosted Tesseract /ocr/* assets (eng, hin, mar).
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
        maxEntries: 50,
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
      {
        handlerDidError: async () => Response.error(),
      },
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
// PART 3 PUSH HANDLERS
// Privacy-safe notification rendering + internal deep-link navigation only.
// =========================================================================

function sanitizeNotificationUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '/notifications';
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/notifications';
  }
  return trimmed;
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const title = typeof payload.title === 'string' && payload.title.trim()
    ? payload.title.trim()
    : 'MediBridge';
  const body = typeof payload.body === 'string' && payload.body.trim()
    ? payload.body.trim()
    : 'You have a new update.';
  const targetUrl = sanitizeNotificationUrl(payload.url);
  const tag = typeof payload.tag === 'string' && payload.tag.trim()
    ? payload.tag.trim()
    : undefined;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192.png',
      badge: '/pwa-192.png',
      tag,
      renotify: Boolean(tag),
      data: { url: targetUrl },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const safePath = sanitizeNotificationUrl(event.notification?.data?.url);
  const fullUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        try {
          const clientUrl = new URL(client.url);
          if (clientUrl.origin === self.location.origin) {
            await client.focus();
            if (typeof client.navigate === 'function') {
              await client.navigate(fullUrl);
            }
            return;
          }
        } catch {
          // ignore invalid client URL
        }
      }

      if (typeof self.clients.openWindow === 'function') {
        await self.clients.openWindow(fullUrl);
      }
    })()
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const applicationServerKey = event.oldSubscription?.options?.applicationServerKey;
        if (!applicationServerKey) return;
        const newSubscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
        const json = newSubscription?.toJSON?.();
        if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) return;
        await fetch('/api/push/subscribe', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: {
              endpoint: json.endpoint,
              keys: {
                p256dh: json.keys.p256dh,
                auth: json.keys.auth,
              },
            },
          }),
        });
      } catch {
        // Subscription renewal is best-effort; ignored if user signed out
      }
    })()
  );
});
