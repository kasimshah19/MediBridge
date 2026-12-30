import axios from 'axios';
import { markFirstPwaAction } from '../pwa/installPromptUtils';
import {
  createIdempotencyKey,
  shouldAttachIdempotencyKey,
} from '../utils/idempotency';
import { captureClientException } from '../utils/monitoring';

/**
 * Global Axios instance configured with API baseURL and cookie credentials.
 */
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 45000, // 45 seconds for cold start resilience
});

export function clearAxiosAuth() {
  if (api?.defaults?.headers?.common) {
    delete api.defaults.headers.common.Authorization;
  }
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem('mb_auth_token');
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('mb_auth_token');
  }
}

// Detect slow first bootstrap requests (> 8s), block offline writes, and attach session fallback header if present
api.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase();
  if (
    !['get', 'head', 'options'].includes(method) &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false
  ) {
    const offlineErr = new Error(
      'You are offline. Write actions cannot be queued and require an internet connection.'
    );
    offlineErr.config = config;
    offlineErr.isOfflineBlocked = true;
    offlineErr.response = {
      status: 0,
      data: {
        code: 'OFFLINE_ACTION_BLOCKED',
        message: offlineErr.message,
      },
    };
    return Promise.reject(offlineErr);
  }

  if (typeof sessionStorage !== 'undefined') {
    const token = sessionStorage.getItem('mb_auth_token');
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }

  // Attach one UUID v4 Idempotency-Key on critical POST requests if not already present.
  // Because it is stored on config.headers, automatic retries for network/502/503/504 reuse the exact same key.
  if (
    shouldAttachIdempotencyKey(method, config.url) &&
    !config.headers['Idempotency-Key'] &&
    !config.headers['idempotency-key']
  ) {
    config.headers['Idempotency-Key'] = createIdempotencyKey();
  }

  const isBootstrapCall =
    config.url?.includes('/auth/session') ||
    config.url?.includes('/auth/me') ||
    config.url?.includes('/health');

  if (typeof window !== 'undefined' && isBootstrapCall && !config._skipWakeDetect) {
    config._wakeTimer = window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('server-waking', {
          detail: {
            isBootstrap: true,
            message: 'MediBridge is waking up. Free hosting sleeps when idle. This takes up to a minute.',
          },
        })
      );
    }, 8000);
  }
  return config;
});

const clearWakeTimer = (config) => {
  if (typeof window !== 'undefined' && config?._wakeTimer) {
    window.clearTimeout(config._wakeTimer);
    config._wakeTimer = null;
  }
};

// Response interceptor: handle waking state, 429 rate limits, and 401 session expiry
api.interceptors.response.use(
  (response) => {
    clearWakeTimer(response.config);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('server-ready'));
    }
    const method = (response.config?.method || 'get').toLowerCase();
    const url = String(response.config?.url || '');
    if (
      !['get', 'head', 'options'].includes(method) &&
      !url.includes('/auth/logout') &&
      !url.includes('/auth/session')
    ) {
      markFirstPwaAction();
    }
    return response;
  },
  async (error) => {
    const config = error.config || {};
    clearWakeTimer(config);

    const isAuthBootstrap =
      config.url?.includes('/auth/session') || config.url?.includes('/auth/me');
    const isHealthCheck = config.url?.includes('/health');
    const isLoginEndpoint = config.url?.includes('/auth/login');
    const isRegisterEndpoint = config.url?.includes('/auth/register');

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    // Handle Render cold start (502/503/504, timeout > 8s, or network error while online)
    const isColdStart =
      !isOffline &&
      (error.response?.status === 502 ||
        error.response?.status === 503 ||
        error.response?.status === 504 ||
        error.code === 'ECONNABORTED' ||
        error.message?.includes('Network Error'));

    if (isColdStart) {
      const isBootstrap = Boolean(isAuthBootstrap || isHealthCheck);
      if (typeof window !== 'undefined' && !config._skipWakeDetect) {
        window.dispatchEvent(
          new CustomEvent('server-waking', {
            detail: {
              isBootstrap,
              message: isBootstrap
                ? 'MediBridge is waking up. Free hosting sleeps when idle. This takes up to a minute.'
                : 'Reconnecting to MediBridge server...',
            },
          })
        );
      }

      if (!config._isRetry && !config._skipWakeDetect) {
        config._isRetry = true;
        await new Promise((r) => setTimeout(r, 4000));
        return api(config);
      }
    }

    // Handle 429 Rate Limiting globally
    if (error.response?.status === 429 && typeof window !== 'undefined') {
      const retryAfterHeader = error.response.headers?.['retry-after'];
      window.dispatchEvent(
        new CustomEvent('api-rate-limited', {
          detail: {
            retryAfter: retryAfterHeader || null,
            message:
              error.response?.data?.message ||
              (retryAfterHeader
                ? `Too many requests. Please retry after ${retryAfterHeader}s.`
                : 'Rate limit exceeded. Please wait a moment.'),
          },
        })
      );
    }

    // Handle 403 Forbidden feedback
    if (error.response?.status === 403 && typeof window !== 'undefined') {
      const msg = error.response?.data?.message || 'Access denied for this action.';
      if (/suspended|blocked/i.test(msg)) {
        window.dispatchEvent(
          new CustomEvent('api-session-expired', {
            detail: { reason: msg, forcedLogout: true },
          })
        );
      }
    }

    // Clear stored token & emit session expired modal if non-bootstrap 401
    if (error.response?.status === 401 && typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('mb_auth_token');
    }

    if (
      error.response?.status === 401 &&
      !isAuthBootstrap &&
      !isHealthCheck &&
      !isLoginEndpoint &&
      !isRegisterEndpoint &&
      !(typeof window !== 'undefined' && window.__mbLoggingOut)
    ) {
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        const currentPath = `${window.location.pathname}${window.location.search}`;
        window.dispatchEvent(
          new CustomEvent('api-session-expired', {
            detail: {
              next: currentPath.startsWith('/') && !currentPath.startsWith('//') ? currentPath : '',
              reason: 'Your session has expired. Please sign in again to continue.',
            },
          })
        );
      }
    }

    const responseStatus = error.response?.status;
    if (typeof responseStatus === 'number' && responseStatus >= 500) {
      const requestId =
        error.response?.headers?.['x-request-id'] ||
        error.response?.data?.requestId ||
        null;
      captureClientException(error, {
        module: 'http-client',
        statusCode: responseStatus,
        requestId,
        route: config.url || null,
      });
    }

    return Promise.reject(error);
  }
);

export default api;
