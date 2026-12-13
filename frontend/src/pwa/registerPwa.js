import { Workbox } from 'workbox-window';

/* global __APP_VERSION__ */
export const CLIENT_APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? String(__APP_VERSION__) : '1.0.0';

const SEEN_API_VERSION_KEY = 'mb_seen_api_version';
let activeWorkbox = null;
let reloadScheduled = false;

function parseSemverTuple(raw) {
  const match = String(raw || '').match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Compares client bundle version against the API-reported version.
 * Returns true when API advertises a higher semver (e.g. 1.2.0 > 1.0.0)
 * or when a previously observed session API version changed mid-session.
 */
export function isNewerAppVersion(clientVersion, apiVersion, seenApiVersion = null) {
  if (!apiVersion || typeof apiVersion !== 'string') return false;
  const cleanApi = apiVersion.trim();
  if (!cleanApi) return false;

  const clientSemver = parseSemverTuple(clientVersion);
  const apiSemver = parseSemverTuple(cleanApi);
  if (clientSemver && apiSemver) {
    for (let i = 0; i < 3; i += 1) {
      if (apiSemver[i] > clientSemver[i]) return true;
      if (apiSemver[i] < clientSemver[i]) return false;
    }
  }

  if (seenApiVersion && seenApiVersion !== cleanApi) {
    return true;
  }

  return false;
}

export function emitPwaUpdateAvailable(applyFn) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('pwa-update-available', {
      detail: { applyUpdate: applyFn },
    })
  );
}

/**
 * Evaluates `/api/public/config` appVersion and emits a reload prompt
 * when the backend reports a newer version than the running client/SW.
 */
export function checkApiAppVersion(apiVersion) {
  if (!apiVersion || typeof apiVersion !== 'string') return false;
  const clean = apiVersion.trim();
  let seen = null;
  if (typeof sessionStorage !== 'undefined') {
    try {
      seen = sessionStorage.getItem(SEEN_API_VERSION_KEY);
      if (!seen) {
        sessionStorage.setItem(SEEN_API_VERSION_KEY, clean);
      }
    } catch {
      // ignore storage errors
    }
  }

  const mismatch = isNewerAppVersion(CLIENT_APP_VERSION, clean, seen);
  if (mismatch) {
    emitPwaUpdateAvailable(() => applyPwaUpdate(clean));
  }
  return mismatch;
}

export function applyPwaUpdate(nextSeenApiVersion = null) {
  if (typeof sessionStorage !== 'undefined' && nextSeenApiVersion) {
    try {
      sessionStorage.setItem(SEEN_API_VERSION_KEY, String(nextSeenApiVersion));
    } catch {
      // ignore
    }
  }

  if (activeWorkbox) {
    if (!reloadScheduled) {
      reloadScheduled = true;
      activeWorkbox.addEventListener('controlling', () => {
        window.location.reload();
      });
    }
    try {
      activeWorkbox.messageSkipWaiting();
    } catch {
      window.location.reload();
    }
    return;
  }

  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

/**
 * Clears all runtime caches on logout (via SW message and direct Cache Storage API),
 * preserving workbox precache entries and keeping SW registration intact.
 */
export async function clearRuntimeCachesOnLogout() {
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
    try {
      navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_RUNTIME_CACHES' });
    } catch {
      // ignore message failure
    }
  }
  if (typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => !name.startsWith('workbox-precache'))
          .map((name) => caches.delete(name))
      );
    } catch {
      // ignore cache API errors
    }
  }
}

/**
 * Registers the Workbox-powered `/sw.js` in production/preview contexts and wires update prompts.
 */
export function registerPwaServiceWorker() {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !window.isSecureContext
  ) {
    return null;
  }

  // Skip registration during automated Vite dev HMR unless explicitly enabled
  if (import.meta.env?.DEV) {
    return null;
  }

  const wb = new Workbox('/sw.js', { scope: '/' });
  activeWorkbox = wb;

  wb.addEventListener('waiting', () => {
    emitPwaUpdateAvailable(() => applyPwaUpdate());
  });

  wb.register().catch(() => {
    // Non-fatal in restricted/test contexts
  });

  return wb;
}
