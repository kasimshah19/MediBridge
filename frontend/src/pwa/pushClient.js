import { isIosSafari, isStandaloneMode } from './installPromptUtils';
import { subscribePush as apiSubscribePush, unsubscribePush as apiUnsubscribePush } from '../api/push.api';

/**
 * Converts a URL-safe base64 VAPID public key string into a Uint8Array.
 *
 * @param {string} base64String
 * @returns {Uint8Array}
 */
export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (String(base64String || '').length % 4)) % 4);
  const base64 = (String(base64String || '') + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = typeof window !== 'undefined' && window.atob ? window.atob(base64) : atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Computes lowercase SHA-256 hex digest for endpoint matching without leaking raw URLs.
 *
 * @param {string} value
 * @returns {Promise<string>}
 */
export async function sha256Hex(value) {
  if (!value || typeof crypto === 'undefined' || !crypto.subtle) {
    return '';
  }
  try {
    const encoded = new TextEncoder().encode(String(value));
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

/**
 * Evaluates current browser / OS Web Push capability without requesting permission.
 */
export function getPushEnvironmentState() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      requiresIosInstall: false,
      permission: 'unsupported',
      reason: 'unsupported',
    };
  }

  const iosSafari = isIosSafari();
  const standalone = isStandaloneMode();
  if (iosSafari && !standalone) {
    return {
      supported: false,
      requiresIosInstall: true,
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'default',
      reason: 'ios_requires_home_screen',
    };
  }

  const hasNotification = typeof Notification !== 'undefined' && Boolean(Notification);
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window && Boolean(window.PushManager);

  if (!hasNotification || !hasServiceWorker || !hasPushManager) {
    return {
      supported: false,
      requiresIosInstall: false,
      permission: 'unsupported',
      reason: 'unsupported',
    };
  }

  return {
    supported: true,
    requiresIosInstall: false,
    permission: Notification.permission,
    reason: Notification.permission === 'denied' ? 'permission_denied' : null,
  };
}

/**
 * Resolves active ServiceWorkerRegistration without hanging forever if SW isn't registered.
 *
 * @param {number} [timeoutMs=2000]
 * @returns {Promise<ServiceWorkerRegistration|null>}
 */
export async function getActiveServiceWorkerRegistration(timeoutMs = 2000) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    if (typeof navigator.serviceWorker.getRegistration === 'function') {
      const existing = await Promise.race([
        navigator.serviceWorker.getRegistration(),
        new Promise((resolve) => {
          setTimeout(() => resolve(null), Math.min(800, timeoutMs));
        }),
      ]).catch(() => null);
      if (existing) return existing;
    }

    if (navigator.serviceWorker.ready) {
      const ready = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => {
          setTimeout(() => resolve(null), timeoutMs);
        }),
      ]).catch(() => null);
      return ready || null;
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Returns the browser's current PushSubscription if already subscribed, or null.
 */
export async function getCurrentPushSubscription() {
  const reg = await getActiveServiceWorkerRegistration(1200);
  if (!reg?.pushManager?.getSubscription) {
    return null;
  }
  try {
    return (
      (await Promise.race([
        reg.pushManager.getSubscription(),
        new Promise((resolve) => {
          setTimeout(() => resolve(null), 1200);
        }),
      ])) || null
    );
  } catch {
    return null;
  }
}

export async function getCurrentPushEndpoint() {
  const sub = await getCurrentPushSubscription();
  return sub?.endpoint || '';
}

export async function getCurrentPushEndpointHash() {
  const endpoint = await getCurrentPushEndpoint();
  return endpoint ? sha256Hex(endpoint) : '';
}

function serializeSubscription(subscription) {
  if (!subscription) return null;
  const json = typeof subscription.toJSON === 'function' ? subscription.toJSON() : null;
  const endpoint = json?.endpoint || subscription.endpoint;
  const keys = json?.keys || subscription.keys;
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    return null;
  }
  return {
    endpoint,
    keys: {
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
  };
}

/**
 * Requests permission on explicit user action, subscribes via PushManager, and registers on server.
 */
export async function enablePushOnThisDevice({ vapidPublicKey, language }) {
  const env = getPushEnvironmentState();
  if (!env.supported) {
    const err = new Error(env.requiresIosInstall ? 'IOS_INSTALL_REQUIRED' : 'PUSH_UNSUPPORTED');
    err.code = env.reason;
    throw err;
  }
  if (!vapidPublicKey) {
    const err = new Error('VAPID_NOT_CONFIGURED');
    err.code = 'VAPID_NOT_CONFIGURED';
    throw err;
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    const err = new Error(permission === 'denied' ? 'PERMISSION_DENIED' : 'PERMISSION_DISMISSED');
    err.code = permission === 'denied' ? 'permission_denied' : 'permission_dismissed';
    throw err;
  }

  const reg = await getActiveServiceWorkerRegistration(3000);
  if (!reg?.pushManager) {
    const err = new Error('NO_SERVICE_WORKER');
    err.code = 'no_service_worker';
    throw err;
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }

  const serialized = serializeSubscription(sub);
  if (!serialized) {
    const err = new Error('INVALID_SUBSCRIPTION');
    err.code = 'invalid_subscription';
    throw err;
  }

  const res = await apiSubscribePush({
    subscription: serialized,
    language,
  });

  return {
    device: res?.data?.device || null,
    endpointHash: await sha256Hex(serialized.endpoint),
  };
}

/**
 * Unregisters this device on the backend and unsubscribes the browser PushSubscription.
 */
export async function disablePushOnThisDevice() {
  const sub = await getCurrentPushSubscription();
  const endpoint = sub?.endpoint || '';
  if (endpoint) {
    try {
      await apiUnsubscribePush({ endpoint });
    } catch {
      // ignore backend errors so local browser unsubscribe still runs
    }
  }
  if (sub && typeof sub.unsubscribe === 'function') {
    try {
      await sub.unsubscribe();
    } catch {
      // ignore local unsubscribe failures
    }
  }
}
