export const INSTALL_DISMISSED_KEY = 'mb_pwa_install_dismissed_at';
export const FIRST_ACTION_KEY = 'mb_pwa_first_action_done';
export const DISMISS_WINDOW_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

let capturedDeferredPrompt = null;
const promptSubscribers = new Set();

export function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
  } catch {
    // ignore matchMedia errors
  }
  return Boolean(typeof navigator !== 'undefined' && navigator.standalone === true);
}

export function isIosSafari(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  if (!userAgent) return false;
  const isIos = /iPhone|iPad|iPod/i.test(userAgent);
  const isWebKit = /WebKit/i.test(userAgent);
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser/i.test(userAgent);
  return isIos && isWebKit && !isOtherBrowser;
}

export function isRestrictedInstallRoute(pathname = '') {
  const clean = String(pathname || '').toLowerCase();
  return /^\/ngo\/handover(?:-scan|s?\/scan)(?:\/|$)/.test(clean);
}

export function isDismissedWithinDays(now = Date.now(), days = DISMISS_WINDOW_DAYS) {
  if (typeof localStorage === 'undefined') return false;
  try {
    const raw = localStorage.getItem(INSTALL_DISMISSED_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || ts <= 0) return false;
    return now - ts < days * MS_PER_DAY;
  } catch {
    return false;
  }
}

export function dismissInstallPrompt(now = Date.now()) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(INSTALL_DISMISSED_KEY, String(now));
  } catch {
    // ignore storage errors
  }
}

export function hasCompletedFirstAction() {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(FIRST_ACTION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markFirstPwaAction() {
  if (typeof localStorage !== 'undefined') {
    try {
      if (localStorage.getItem(FIRST_ACTION_KEY) !== '1') {
        localStorage.setItem(FIRST_ACTION_KEY, '1');
      }
    } catch {
      // ignore storage errors
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mb-pwa-action-completed'));
  }
}

export function getCapturedInstallPrompt() {
  return capturedDeferredPrompt;
}

export function clearCapturedInstallPrompt() {
  capturedDeferredPrompt = null;
  promptSubscribers.forEach((cb) => cb(null));
}

export function subscribeToInstallPrompt(cb) {
  promptSubscribers.add(cb);
  return () => promptSubscribers.delete(cb);
}

export function initInstallPromptCapture() {
  if (typeof window === 'undefined') return undefined;
  const handler = (event) => {
    event.preventDefault();
    capturedDeferredPrompt = event;
    promptSubscribers.forEach((cb) => cb(event));
  };
  const installedHandler = () => {
    capturedDeferredPrompt = null;
    promptSubscribers.forEach((cb) => cb(null));
  };
  window.addEventListener('beforeinstallprompt', handler);
  window.addEventListener('appinstalled', installedHandler);
  return () => {
    window.removeEventListener('beforeinstallprompt', handler);
    window.removeEventListener('appinstalled', installedHandler);
  };
}
