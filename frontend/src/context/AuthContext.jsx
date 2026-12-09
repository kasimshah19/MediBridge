import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  getMe,
  getSession,
  login as apiLogin,
  register as apiRegister,
  logout as apiLogout,
} from '../api/auth.api';
import { updateMe as apiUpdateMe } from '../api/user.api';
import toast from 'react-hot-toast';

const AuthContext = createContext(null);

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

  const clearAuthState = useCallback(() => {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('mb_auth_token');
    }
    setUser(null);
    setRememberMe(false);
    setSessionExpiresAt(null);
  }, []);

  // Bootstrap user from /auth/session (or /auth/me). Only clears auth state on explicit unauthenticated/401, never on cold-start/network errors.
  const refreshUser = useCallback(async () => {
    try {
      const response = typeof getSession === 'function' ? await getSession() : await getMe();
      const data = response?.data;
      if (data?.user && data?.authenticated !== false) {
        setUser(data.user);
        setRememberMe(Boolean(data.rememberMe));
        setSessionExpiresAt(data.sessionExpiresAt || null);
        return data.user;
      }
      clearAuthState();
    } catch (err) {
      if (err?.response?.status === 404 && typeof getMe === 'function') {
        try {
          const fallback = await getMe();
          const fbData = fallback?.data;
          if (fbData?.user) {
            setUser(fbData.user);
            setRememberMe(Boolean(fbData.rememberMe));
            setSessionExpiresAt(fbData.sessionExpiresAt || null);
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

  const login = async (credentials) => {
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
      return res.data.user;
    }
    throw new Error(res?.message || 'Login failed');
  };

  const register = async (userData) => {
    const res = await apiRegister(userData);
    if (res?.data?.user) {
      if (res.data.token && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('mb_auth_token', res.data.token);
      }
      setUser(res.data.user);
      setRememberMe(false);
      setSessionExpiresAt(null);
      return res.data.user;
    }
    throw new Error(res?.message || 'Registration failed');
  };

  const logout = async () => {
    try {
      await apiLogout();
    } catch {
      // Ignore network errors on logout
    } finally {
      clearAuthState();
      toast.success('Signed out successfully');
      window.location.href = '/login';
    }
  };

  const updateProfile = async (data) => {
    const res = await apiUpdateMe(data);
    if (res?.data?.user) {
      setUser(res.data.user);
      return res.data.user;
    }
    return null;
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
