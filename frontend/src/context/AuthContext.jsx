import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getMe,
  getSession,
  login as apiLogin,
  register as apiRegister,
  logout as apiLogout,
} from '../api/auth.api';
import { clearAxiosAuth } from '../api/axios';
import { clearRuntimeCachesOnLogout } from '../pwa/registerPwa';
import { getCurrentPushEndpoint } from '../pwa/pushClient';
import { updateMe as apiUpdateMe } from '../api/user.api';
import i18n, { syncUserPreferredLanguage, normalizeLanguageCode, LANGUAGE_STORAGE_KEY } from '../i18n';
import toast from 'react-hot-toast';

const AuthContext = createContext(null);
const LOGOUT_CHANNEL_NAME = 'medibridge_auth';
const LOGOUT_STORAGE_KEY = 'mb_logout_at';

export const getDashboardPathForUser = (user) => {
  if (!user) return '/login';

  // NGO follows organization onboarding flow
  if (user.role === 'ngo') {
    return user.approvalStatus === 'approved' ? '/ngo/dashboard' : '/ngo/onboarding';
  }

  // Pharmacist requires admin verification
  if (user.role === 'pharmacist' && user.approvalStatus !== 'approved') {
    return '/approval-pending';
  }

  switch (user.role) {
    case 'admin':
      return '/admin/dashboard';
    case 'pharmacist':
      return '/pharmacist/dashboard';
    case 'donor':
    default:
      return '/donor/dashboard';
  }
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [rememberMe, setRememberMe] = useState(false);
  const [sessionExpiresAt, setSessionExpiresAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const isLoggingOutRef = useRef(false);
  const authEpochRef = useRef(0);
  const logoutChannelRef = useRef(null);
  const navigate = useNavigate();

  const clearAuthState = useCallback(() => {
    authEpochRef.current += 1;
    clearAxiosAuth();
    setUser(null);
    setRememberMe(false);
    setSessionExpiresAt(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('api-logged-out'));
    }
  }, []);

  // Bootstrap user from /auth/session (or /auth/me). Only clears auth state on explicit unauthenticated/401, never on cold-start/network errors.
  const refreshUser = useCallback(async () => {
    if (isLoggingOutRef.current) {
      return null;
    }
    const requestEpoch = authEpochRef.current;
    try {
      const response = typeof getSession === 'function' ? await getSession() : await getMe();
      if (isLoggingOutRef.current || authEpochRef.current !== requestEpoch) {
        return null;
      }
      const data = response?.data;
      if (data?.user && data?.authenticated !== false) {
        setUser(data.user);
        setRememberMe(Boolean(data.rememberMe));
        setSessionExpiresAt(data.sessionExpiresAt || null);
        syncUserPreferredLanguage(data.user.preferredLanguage);
        return data.user;
      }
      clearAuthState();
    } catch (err) {
      if (isLoggingOutRef.current || authEpochRef.current !== requestEpoch) {
        return null;
      }
      if (err?.response?.status === 404 && typeof getMe === 'function') {
        try {
          const fallback = await getMe();
          if (isLoggingOutRef.current || authEpochRef.current !== requestEpoch) return null;
          const fbData = fallback?.data;
          if (fbData?.user) {
            setUser(fbData.user);
            setRememberMe(Boolean(fbData.rememberMe));
            setSessionExpiresAt(fbData.sessionExpiresAt || null);
            syncUserPreferredLanguage(fbData.user.preferredLanguage);
            return fbData.user;
          }
          clearAuthState();
          return null;
        } catch (fbErr) {
          const fbStatus = fbErr?.response?.status;
          if (fbStatus === 401 || fbStatus === 403) {
            clearAuthState();
          }
          return null;
        }
      }

      const status = err?.response?.status;
      if (status === 401 || (status === 403 && /suspended|blocked/i.test(err?.response?.data?.message || ''))) {
        clearAuthState();
      }
      // Network error or 5xx/cold-start timeout: preserve existing auth state instead of forcing logout
    } finally {
      setLoading(false);
    }
    return null;
  }, [clearAuthState]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Cross-tab logout listener (BroadcastChannel + localStorage storage event fallback)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleExternalLogout = () => {
      if (isLoggingOutRef.current) return;
      clearAuthState();
      toast.success(i18n.t('common:signedOut', { defaultValue: 'Signed out' }), { id: 'signed-out-toast' });
      navigate('/login', { replace: true });
    };

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(LOGOUT_CHANNEL_NAME);
        logoutChannelRef.current = channel;
        channel.onmessage = (event) => {
          if (event?.data?.type === 'LOGOUT') {
            handleExternalLogout();
          }
        };
      } catch {
        channel = null;
      }
    }

    const onStorage = (event) => {
      if (event.key === LOGOUT_STORAGE_KEY && event.newValue) {
        handleExternalLogout();
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      if (channel) {
        try {
          channel.close();
        } catch {
          // ignore close errors
        }
      }
      if (logoutChannelRef.current === channel) {
        logoutChannelRef.current = null;
      }
    };
  }, [clearAuthState, navigate]);

  const login = async (credentials) => {
    isLoggingOutRef.current = false;
    authEpochRef.current += 1;
    if (typeof window !== 'undefined') {
      window.__mbLoggingOut = false;
    }
    const payload = {
      ...credentials,
      rememberMe: Boolean(credentials?.rememberMe),
    };
    const res = await apiLogin(payload);
    if (res?.data?.user) {
      if (res.data.token && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('mb_auth_token', res.data.token);
      }
      setUser(res.data.user);
      setRememberMe(Boolean(res.data.rememberMe ?? payload.rememberMe));
      setSessionExpiresAt(res.data.sessionExpiresAt || null);
      syncUserPreferredLanguage(res.data.user.preferredLanguage);
      return res.data.user;
    }
    throw new Error(res?.message || 'Login failed');
  };

  const register = async (userData) => {
    isLoggingOutRef.current = false;
    authEpochRef.current += 1;
    if (typeof window !== 'undefined') {
      window.__mbLoggingOut = false;
    }
    const res = await apiRegister(userData);
    if (res?.data?.user) {
      if (res.data.token && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('mb_auth_token', res.data.token);
      }
      setUser(res.data.user);
      setRememberMe(false);
      setSessionExpiresAt(null);
      syncUserPreferredLanguage(res.data.user.preferredLanguage);
      return res.data.user;
    }
    throw new Error(res?.message || 'Registration failed');
  };

  const logout = async () => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    authEpochRef.current += 1;
    if (typeof window !== 'undefined') {
      window.__mbLoggingOut = true;
      window.dispatchEvent(new CustomEvent('api-logged-out'));
    }

    try {
      const canHavePushSubscription =
        typeof Notification !== 'undefined' && Notification.permission === 'granted';
      const pushEndpoint = canHavePushSubscription
        ? await Promise.race([
            getCurrentPushEndpoint(),
            new Promise((resolve) => {
              setTimeout(() => resolve(''), 300);
            }),
          ]).catch(() => '')
        : '';
      await apiLogout(pushEndpoint ? { pushEndpoint } : {});
    } catch {
      // Logout must still clear client state and navigate even on 4xx/5xx/network failures
    } finally {
      navigate('/login', { replace: true });
      clearAuthState();
      clearRuntimeCachesOnLogout().catch(() => {});

      if (logoutChannelRef.current) {
        try {
          logoutChannelRef.current.postMessage({ type: 'LOGOUT', at: Date.now() });
        } catch {
          // ignore
        }
      } else if (typeof BroadcastChannel !== 'undefined') {
        try {
          const ch = new BroadcastChannel(LOGOUT_CHANNEL_NAME);
          ch.postMessage({ type: 'LOGOUT', at: Date.now() });
        } catch {
          // ignore
        }
      }
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(LOGOUT_STORAGE_KEY, String(Date.now()));
        } catch {
          // ignore
        }
      }

      toast.success(i18n.t('common:signedOut', { defaultValue: 'Signed out' }), { id: 'signed-out-toast' });
      isLoggingOutRef.current = false;
      if (typeof window !== 'undefined') {
        window.__mbLoggingOut = false;
      }
    }
  };

  const updateProfile = async (data) => {
    const res = await apiUpdateMe(data);
    if (res?.data?.user) {
      setUser(res.data.user);
      if (res.data.user.preferredLanguage) {
        syncUserPreferredLanguage(res.data.user.preferredLanguage);
      }
      return res.data.user;
    }
    return null;
  };

  const updateLanguage = async (nextLang) => {
    const normalized = normalizeLanguageCode(nextLang);
    await i18n.changeLanguage(normalized);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
      } catch {
        // ignore storage quota errors
      }
    }
    if (user?._id && normalized !== 'en-XA') {
      try {
        const res = await apiUpdateMe({ preferredLanguage: normalized });
        if (res?.data?.user) {
          setUser(res.data.user);
        }
      } catch {
        // Keep instant local UI switch even if network save fails transiently
      }
    }
    return normalized;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        rememberMe,
        sessionExpiresAt,
        loading,
        login,
        register,
        logout,
        refreshUser,
        updateProfile,
        updateLanguage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
