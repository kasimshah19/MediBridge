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
  const [loading, setLoading] = useState(true);

  // Bootstrap user from /auth/session (non-401 check; falls back to /auth/me if needed)
  const refreshUser = useCallback(async () => {
    try {
      const response = typeof getSession === 'function' ? await getSession() : await getMe();
      if (response?.data?.user) {
        setUser(response.data.user);
        return response.data.user;
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('mb_auth_token');
      }
      setUser(null);
    } catch (err) {
      if (err?.response?.status === 404 && typeof getMe === 'function') {
        try {
          const fallback = await getMe();
          if (fallback?.data?.user) {
            setUser(fallback.data.user);
            return fallback.data.user;
          }
        } catch {
          // Fall through to unauthenticated state
        }
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('mb_auth_token');
      }
      setUser(null);
    } finally {
      setLoading(false);
    }
    return null;
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (credentials) => {
    const res = await apiLogin(credentials);
    if (res?.data?.user) {
      if (res.data.token && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('mb_auth_token', res.data.token);
      }
      setUser(res.data.user);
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
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('mb_auth_token');
      }
      setUser(null);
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
