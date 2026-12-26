import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import i18n, { LANGUAGE_STORAGE_KEY } from '../i18n';
import SlaBadge from '../components/verification/SlaBadge';

const mockApi = vi.hoisted(() => ({
  getSession: vi.fn(),
  getMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  updateMe: vi.fn(),
  clearAxiosAuth: vi.fn(),
  clearRuntimeCachesOnLogout: vi.fn().mockResolvedValue(),
  getCurrentPushEndpoint: vi.fn().mockResolvedValue(''),
}));

vi.mock('../api/auth.api', () => ({
  getSession: mockApi.getSession,
  getMe: mockApi.getMe,
  login: mockApi.login,
  register: mockApi.register,
  logout: mockApi.logout,
}));

vi.mock('../api/user.api', () => ({
  updateMe: mockApi.updateMe,
}));

vi.mock('../api/axios', () => ({
  clearAxiosAuth: mockApi.clearAxiosAuth,
  default: {
    get: vi.fn(),
    post: vi.fn(),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
    defaults: { headers: { common: {} } },
  },
}));

vi.mock('../pwa/registerPwa', () => ({
  clearRuntimeCachesOnLogout: mockApi.clearRuntimeCachesOnLogout,
}));

vi.mock('../pwa/pushClient', () => ({
  getCurrentPushEndpoint: mockApi.getCurrentPushEndpoint,
}));

vi.mock('../hooks/usePublicConfig', () => ({
  __esModule: true,
  useFeatureEnabled: () => ({ enabled: true }),
  default: () => ({ config: { features: { inventory: true, nameNormalization: true, anomalyAlerts: true } }, loading: false }),
}));

import { AuthProvider, useAuth } from '../context/AuthContext';
import Sidebar from '../components/layout/Sidebar';

function AuthHarness() {
  const { user, loading, logout, refreshUser, updateLanguage } = useAuth();
  const loc = useLocation();
  return (
    <div>
      <span data-testid="path">{loc.pathname}</span>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="user-email">{user?.email || 'anon'}</span>
      <span data-testid="user-lang">{user?.preferredLanguage || 'none'}</span>
      <button type="button" onClick={() => logout()}>
        do-logout
      </button>
      <button type="button" onClick={() => refreshUser()}>
        do-refresh
      </button>
      <button type="button" onClick={() => updateLanguage('hi')}>
        lang-hi
      </button>
      <button type="button" onClick={() => updateLanguage('mr')}>
        lang-mr
      </button>
      <button type="button" onClick={() => updateLanguage('en')}>
        lang-en
      </button>
    </div>
  );
}

describe('Section C Coverage: AuthContext BroadcastChannel/Language & SlaBadge', () => {
  const originalBroadcastChannel = globalThis.BroadcastChannel;
  let channels = [];

  beforeEach(async () => {
    channels = [];
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    await act(async () => {
      await i18n.changeLanguage('en');
    });

    class MockBroadcastChannel {
      constructor(name) {
        this.name = name;
        this.onmessage = null;
        this.closed = false;
        this.postMessage = vi.fn((msg) => {
          for (const ch of channels) {
            if (ch !== this && ch.name === this.name && !ch.closed && ch.onmessage) {
              ch.onmessage({ data: msg });
            }
          }
        });
        this.close = vi.fn(() => {
          this.closed = true;
        });
        channels.push(this);
      }
    }
    globalThis.BroadcastChannel = MockBroadcastChannel;
    window.BroadcastChannel = MockBroadcastChannel;
  });

  afterEach(() => {
    globalThis.BroadcastChannel = originalBroadcastChannel;
    window.BroadcastChannel = originalBroadcastChannel;
  });

  it('clears auth on logout even if API fails, broadcasts LOGOUT via BroadcastChannel, prevents in-flight refreshUser re-login, and reacts to storage fallback', async () => {
    mockApi.getSession.mockResolvedValue({
      data: {
        authenticated: true,
        rememberMe: false,
        user: { _id: 'u1', email: 'donor@sec-c.test', role: 'donor', preferredLanguage: 'en' },
      },
    });
    mockApi.logout.mockRejectedValueOnce(new Error('network down'));

    render(
      <MemoryRouter initialEntries={['/donor/dashboard']}>
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-email').textContent).toBe('donor@sec-c.test');
    });

    // Start an in-flight refreshUser BEFORE clicking logout, then resolve it AFTER logout
    let resolveDeferredSession;
    mockApi.getSession.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDeferredSession = resolve;
        })
    );
    await act(async () => {
      fireEvent.click(screen.getByText('do-refresh'));
    });

    // Click logout while API rejects and refreshUser is still in-flight
    await act(async () => {
      fireEvent.click(screen.getByText('do-logout'));
    });

    await act(async () => {
      resolveDeferredSession({
        data: {
          authenticated: true,
          rememberMe: false,
          user: { _id: 'u1', email: 'ghost-relogin@sec-c.test', role: 'donor' },
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('user-email').textContent).toBe('anon');
      expect(screen.getByTestId('path').textContent).toBe('/login');
    });
    expect(mockApi.clearAxiosAuth).toHaveBeenCalled();

    const authChannel = channels.find((c) => c.name === 'medibridge_auth');
    expect(authChannel?.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'LOGOUT' })
    );

    // Incoming cross-tab BroadcastChannel LOGOUT on an active authenticated session signs out
    mockApi.getSession.mockResolvedValue({
      data: {
        authenticated: true,
        rememberMe: false,
        user: { _id: 'u1', email: 'donor-bc@sec-c.test', role: 'donor', preferredLanguage: 'en' },
      },
    });
    await act(async () => {
      fireEvent.click(screen.getByText('do-refresh'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('user-email').textContent).toBe('donor-bc@sec-c.test');
    });
    const peerChannel = new window.BroadcastChannel('medibridge_auth');
    await act(async () => {
      peerChannel.postMessage({ type: 'LOGOUT', at: Date.now() });
    });
    await waitFor(() => {
      expect(screen.getByTestId('user-email').textContent).toBe('anon');
      expect(screen.getByTestId('path').textContent).toBe('/login');
    });

    // Storage event fallback (when BroadcastChannel is absent or via storage listener) also signs out
    await act(async () => {
      fireEvent.click(screen.getByText('do-refresh'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('user-email').textContent).toBe('donor-bc@sec-c.test');
    });
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'mb_logout_at',
          newValue: String(Date.now()),
        })
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId('user-email').textContent).toBe('anon');
      expect(screen.getByTestId('path').textContent).toBe('/login');
    });
  });

  it('updateLanguage switches i18n instantly, persists to localStorage, updates html[lang], and saves profile preferredLanguage', async () => {
    mockApi.getSession.mockResolvedValue({
      data: {
        authenticated: true,
        rememberMe: false,
        user: { _id: 'u2', email: 'lang@sec-c.test', role: 'donor', preferredLanguage: 'en' },
      },
    });
    mockApi.updateMe
      .mockResolvedValueOnce({
        data: { user: { _id: 'u2', email: 'lang@sec-c.test', role: 'donor', preferredLanguage: 'hi' } },
      })
      .mockRejectedValueOnce(new Error('offline save error'));

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-email').textContent).toBe('lang@sec-c.test');
    });

    await act(async () => {
      fireEvent.click(screen.getByText('lang-hi'));
    });
    await waitFor(() => {
      expect(i18n.language).toBe('hi');
      expect(document.documentElement.lang).toBe('hi');
      expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');
      expect(mockApi.updateMe).toHaveBeenCalledWith({ preferredLanguage: 'hi' });
      expect(screen.getByTestId('user-lang').textContent).toBe('hi');
    });

    // Transient API failure still keeps instant UI language switch and html[lang]
    await act(async () => {
      fireEvent.click(screen.getByText('lang-mr'));
    });
    await waitFor(() => {
      expect(i18n.language).toBe('mr');
      expect(document.documentElement.lang).toBe('mr');
      expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('mr');
    });
  });

  it('SlaBadge renders all SLA states (overdue, due_soon, paused, resolved, on_track), fallback waitingHours, and null safely', () => {
    const states = [
      { state: 'overdue', overdueByHours: 3.5, targetHours: 24 },
      { state: 'due_soon', hoursRemaining: 2, targetHours: 24 },
      { state: 'paused', targetHours: 24 },
      { state: 'resolved', targetHours: 24 },
      { state: 'on_track', hoursRemaining: 14, targetHours: 24 },
    ];

    for (const sla of states) {
      const { unmount } = render(<SlaBadge sla={sla} />);
      const badge = screen.getByTestId('sla-badge');
      expect(badge.getAttribute('data-sla-state')).toBe(sla.state);
      expect(badge.textContent.trim().length).toBeGreaterThan(0);
      unmount();
    }

    const { unmount: unmountWait } = render(<SlaBadge sla={null} waitingHours={6.5} />);
    expect(document.body.textContent).toContain('6.5');
    unmountWait();

    const { container, unmount: unmountEmpty } = render(<SlaBadge sla={null} />);
    expect(container.firstChild).toBeNull();
    unmountEmpty();
  });

  it('renders role Sidebar for donor, pharmacist, ngo, and admin across en, hi, mr without placeholder/Coming soon/Phase labels or broken keys', async () => {
    const roles = ['donor', 'pharmacist', 'ngo', 'admin'];
    for (const lng of ['en', 'hi', 'mr']) {
      await act(async () => {
        await i18n.changeLanguage(lng);
      });

      for (const role of roles) {
        mockApi.getSession.mockResolvedValueOnce({
          data: {
            authenticated: true,
            rememberMe: false,
            user: {
              _id: `u-${role}`,
              name: `${role} user`,
              email: `${role}@sec-c.test`,
              role,
              approvalStatus: 'approved',
              preferredLanguage: lng,
            },
          },
        });

        const { container, unmount } = render(
          <MemoryRouter initialEntries={[`/${role}/dashboard`]}>
            <AuthProvider>
              <Sidebar />
            </AuthProvider>
          </MemoryRouter>
        );

        await waitFor(() => {
          expect(container.textContent?.trim().length).toBeGreaterThan(20);
        });

        const text = container.textContent || '';
        expect(text, `Sidebar ${role} (${lng})`).not.toMatch(/coming soon|phase\s*\d|roadmap|missing key|i18next::|\[object Object\]|\bundefined\b|\bNaN\b/i);
        expect(text, `Sidebar ${role} (${lng}) raw key`).not.toMatch(/\bcommon:nav\./);
        unmount();
      }
    }
  });
});
