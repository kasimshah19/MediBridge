import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getPublicConfig: vi.fn(),
  getMe: vi.fn(),
  getSession: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: mocks.getPublicConfig,
}));

vi.mock('../api/auth.api', () => ({
  getMe: mocks.getMe,
  getSession: mocks.getSession,
  login: mocks.login,
  logout: mocks.logout,
  register: mocks.register,
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
}));

import { AuthProvider, useAuth } from '../context/AuthContext';
import api from '../api/axios';
import Login from '../pages/auth/Login';

function AuthStateProbe() {
  const { user, rememberMe, loading, refreshUser, logout } = useAuth();
  const loc = useLocation();
  if (loading) return <div>Loading auth...</div>;
  return (
    <div>
      <div data-testid="user-email">{user ? user.email : 'guest'}</div>
      <div data-testid="remember-flag">{String(rememberMe)}</div>
      <div data-testid="route">{`${loc.pathname}${loc.search}`}</div>
      <button type="button" onClick={() => refreshUser()}>
        Refresh Auth
      </button>
      <button type="button" onClick={() => logout()}>
        Sign out
      </button>
    </div>
  );
}

describe('Remember Me 30 Days Frontend Behaviour', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mocks.getPublicConfig.mockResolvedValue({
      data: { rememberMeDays: 30, geoRadiiKm: [5, 10, 20] },
    });
  });

  it('Login renders dynamic config helper text and sends rememberMe boolean matching checkbox state', async () => {
    mocks.getSession.mockResolvedValue({
      data: { authenticated: false, user: null, rememberMe: false },
    });
    mocks.login.mockResolvedValue({
      data: {
        user: { _id: 'u1', name: 'Donor One', email: 'd@example.com', role: 'donor', approvalStatus: 'not_required' },
        token: 'jwt-1',
        rememberMe: true,
      },
    });

    const firstLogin = render(
      <MemoryRouter initialEntries={['/login?next=%2Fdonor%2Fnearby']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/donor/nearby" element={<div>Redirected Back After Login</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Keep me signed in on this device for 30 days\. Don't use on shared computers\./i)
    ).toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox', { name: /Remember me for 30 days/i });
    expect(checkbox).not.toBeChecked();

    fireEvent.change(screen.getByPlaceholderText(/you@organization\.org/i), {
      target: { value: 'd@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'StrongPass1!' },
    });

    // Submit with unchecked rememberMe -> rememberMe: false
    fireEvent.click(screen.getByRole('button', { name: /Sign in/i }));
    await waitFor(() => {
      expect(mocks.login).toHaveBeenCalledWith({
        email: 'd@example.com',
        password: 'StrongPass1!',
        rememberMe: false,
      });
    });

    // Finish and unmount the first login before testing a second form. Otherwise
    // both roots briefly expose the same input IDs while the first redirect settles.
    expect(await screen.findByText('Redirected Back After Login')).toBeInTheDocument();
    firstLogin.unmount();

    // Re-render /login to test checked rememberMe -> rememberMe: true and safe ?next redirect
    mocks.getSession.mockResolvedValue({
      data: { authenticated: false, user: null, rememberMe: false },
    });
    mocks.login.mockClear();

    render(
      <MemoryRouter initialEntries={['/login?expired=1&next=%2Fdonor%2Fnearby']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/donor/nearby" element={<div>Returned To Original Page</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    const checkboxes = await screen.findAllByRole('checkbox', { name: /Remember me for 30 days/i });
    const cb = checkboxes[checkboxes.length - 1];
    fireEvent.click(cb);
    expect(cb).toBeChecked();

    const emailInputs = screen.getAllByPlaceholderText(/you@organization\.org/i);
    const pwdInputs = screen.getAllByPlaceholderText('Password');
    const submitBtns = screen.getAllByRole('button', { name: /Sign in/i });
    fireEvent.change(emailInputs[emailInputs.length - 1], { target: { value: 'd@example.com' } });
    fireEvent.change(pwdInputs[pwdInputs.length - 1], { target: { value: 'StrongPass1!' } });
    fireEvent.click(submitBtns[submitBtns.length - 1]);

    await waitFor(() => {
      expect(mocks.login).toHaveBeenCalledWith({
        email: 'd@example.com',
        password: 'StrongPass1!',
        rememberMe: true,
      });
    });
    expect(await screen.findByText('Returned To Original Page')).toBeInTheDocument();
  });

  it('AuthContext keeps user state on cold-start network timeout (503) and only clears on explicit 401', async () => {
    sessionStorage.setItem('mb_auth_token', 'active-token');
    mocks.getSession
      .mockResolvedValueOnce({
        data: {
          authenticated: true,
          user: { _id: 'u1', email: 'keep@example.com', role: 'donor' },
          rememberMe: true,
          sessionExpiresAt: '2027-01-08T00:00:00Z',
        },
      })
      .mockRejectedValueOnce({
        response: { status: 503, data: { message: 'Service Unavailable' } },
      })
      .mockRejectedValueOnce({
        response: { status: 401, data: { message: 'Expired' } },
      });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthStateProbe />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('user-email')).toHaveTextContent('keep@example.com');
    expect(screen.getByTestId('remember-flag')).toHaveTextContent('true');

    // Cold-start 503 preserves active user and token
    fireEvent.click(screen.getByRole('button', { name: /Refresh Auth/i }));
    await waitFor(() => expect(mocks.getSession).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('user-email')).toHaveTextContent('keep@example.com');
    expect(sessionStorage.getItem('mb_auth_token')).toBe('active-token');

    // Real 401 clears user and token
    fireEvent.click(screen.getByRole('button', { name: /Refresh Auth/i }));
    await waitFor(() => {
      expect(screen.getByTestId('user-email')).toHaveTextContent('guest');
    });
    expect(sessionStorage.getItem('mb_auth_token')).toBeNull();
  });

  it('logout clears user, storage tokens, and axios default Authorization even when /auth/logout API fails, avoids re-login during logout, and syncs across tabs via storage event', async () => {
    sessionStorage.setItem('mb_auth_token', 'tok-to-clear');
    localStorage.setItem('mb_auth_token', 'legacy-ls-tok');
    api.defaults.headers.common.Authorization = 'Bearer stale-default';

    mocks.getSession.mockResolvedValue({
      data: {
        authenticated: true,
        user: { _id: 'u2', email: 'logout@example.com', role: 'donor' },
        rememberMe: true,
      },
    });
    mocks.logout.mockRejectedValueOnce(new Error('Network down during logout'));

    render(
      <MemoryRouter initialEntries={['/donor/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route path="/donor/dashboard" element={<AuthStateProbe />} />
            <Route path="/login" element={<div data-testid="login-screen">Login Screen</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('user-email')).toHaveTextContent('logout@example.com');

    fireEvent.click(screen.getByRole('button', { name: /Sign out/i }));

    expect(await screen.findByTestId('login-screen')).toBeInTheDocument();
    expect(sessionStorage.getItem('mb_auth_token')).toBeNull();
    expect(localStorage.getItem('mb_auth_token')).toBeNull();
    expect(api.defaults.headers.common.Authorization).toBeUndefined();

    // Second tab receives storage event and redirects to /login without calling /auth/logout again
    mocks.logout.mockClear();
    render(
      <MemoryRouter initialEntries={['/donor/nearby']}>
        <AuthProvider>
          <Routes>
            <Route path="/donor/nearby" element={<AuthStateProbe />} />
            <Route path="/login" element={<div data-testid="tab2-login">Tab 2 Login Screen</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('user-email')).toHaveTextContent('logout@example.com');
    fireEvent(
      window,
      new StorageEvent('storage', { key: 'mb_logout_at', newValue: String(Date.now()) })
    );
    expect(await screen.findByTestId('tab2-login')).toBeInTheDocument();
    expect(mocks.logout).not.toHaveBeenCalled();
  });
});
