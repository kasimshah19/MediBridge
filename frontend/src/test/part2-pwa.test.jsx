import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import InstallPrompt from '../components/pwa/InstallPrompt';
import UpdatePromptBanner from '../components/pwa/UpdatePromptBanner';
import OfflineBanner from '../components/common/OfflineBanner';
import {
  INSTALL_DISMISSED_KEY,
  FIRST_ACTION_KEY,
  DISMISS_WINDOW_DAYS,
  isStandaloneMode,
  isIosSafari,
  isRestrictedInstallRoute,
  isDismissedWithinDays,
  dismissInstallPrompt,
  markFirstPwaAction,
  clearCapturedInstallPrompt,
  initInstallPromptCapture,
} from '../pwa/installPromptUtils';
import {
  isNewerAppVersion,
  checkApiAppVersion,
  clearRuntimeCachesOnLogout,
} from '../pwa/registerPwa';
import api from '../api/axios';

const mockUseAuth = vi.hoisted(() => vi.fn());
const mockUsePublicConfig = vi.hoisted(() => vi.fn());

vi.mock('../context/AuthContext', () => ({
  __esModule: true,
  useAuth: mockUseAuth,
}));

vi.mock('../hooks/usePublicConfig', () => ({
  __esModule: true,
  usePublicConfig: mockUsePublicConfig,
}));

describe('Part 2: PWA InstallPrompt, UpdatePromptBanner, Offline & Cache Controls', () => {
  const originalUserAgent = navigator.userAgent;
  const originalOnLine = navigator.onLine;
  const originalMatchMedia = window.matchMedia;

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    clearCapturedInstallPrompt();
    await i18n.changeLanguage('en');

    mockUseAuth.mockReturnValue({
      user: { _id: 'donor-1', role: 'donor', name: 'Asha' },
    });
    mockUsePublicConfig.mockReturnValue({
      config: { appVersion: '1.0.0' },
      loading: false,
    });

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: undefined });
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: originalUserAgent,
    });
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: originalOnLine,
    });
    window.matchMedia = originalMatchMedia;
  });

  it('keeps InstallPrompt hidden before login, before first action, on handover scan, and in standalone mode', () => {
    const cleanupCapture = initInstallPromptCapture();
    try {
      const promptSpy = vi.fn().mockResolvedValue(undefined);
      const evt = new Event('beforeinstallprompt');
      evt.prompt = promptSpy;
      evt.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(evt);

      // 1. Not logged in
      mockUseAuth.mockReturnValue({ user: null });
      localStorage.setItem(FIRST_ACTION_KEY, '1');
      const { unmount: unmountHidden } = render(
        <MemoryRouter initialEntries={['/donor/dashboard']}>
          <InstallPrompt />
        </MemoryRouter>
      );
      expect(screen.queryByTestId('pwa-install-prompt')).not.toBeInTheDocument();

      // 2. Logged in, before first action
      mockUseAuth.mockReturnValue({ user: { _id: 'donor-1', role: 'donor' } });
      localStorage.removeItem(FIRST_ACTION_KEY);
      unmountHidden();
      const { unmount: unmountBeforeAction } = render(
        <MemoryRouter initialEntries={['/donor/dashboard']}>
          <InstallPrompt />
        </MemoryRouter>
      );
      expect(screen.queryByTestId('pwa-install-prompt')).not.toBeInTheDocument();
      unmountBeforeAction();

      // 3. Handover scan route stays hidden even after first action
      act(() => {
        markFirstPwaAction();
      });
      const { unmount: unmountScan } = render(
        <MemoryRouter initialEntries={['/ngo/handover/scan']}>
          <InstallPrompt />
        </MemoryRouter>
      );
      expect(screen.queryByTestId('pwa-install-prompt')).not.toBeInTheDocument();
      expect(isRestrictedInstallRoute('/ngo/handover/scan')).toBe(true);
      expect(isRestrictedInstallRoute('/ngo/handovers/scan')).toBe(true);
      expect(isRestrictedInstallRoute('/donor/donate')).toBe(false);
      unmountScan();

      // 4. Standalone display mode hides prompt
      window.matchMedia = vi.fn().mockReturnValue({ matches: true });
      expect(isStandaloneMode()).toBe(true);
      render(
        <MemoryRouter initialEntries={['/donor/dashboard']}>
          <InstallPrompt />
        </MemoryRouter>
      );
      expect(screen.queryByTestId('pwa-install-prompt')).not.toBeInTheDocument();
    } finally {
      cleanupCapture?.();
    }
  });

  it('shows InstallPrompt after first action, persists 30-day dismissal, and detects iOS Safari instructions', async () => {
    const cleanupCapture = initInstallPromptCapture();
    try {
      const promptSpy = vi.fn().mockResolvedValue(undefined);
      const evt = new Event('beforeinstallprompt');
      evt.prompt = promptSpy;
      evt.userChoice = Promise.resolve({ outcome: 'dismissed' });
      window.dispatchEvent(evt);

      render(
        <MemoryRouter initialEntries={['/donor/dashboard']}>
          <InstallPrompt />
        </MemoryRouter>
      );
      expect(screen.queryByTestId('pwa-install-prompt')).not.toBeInTheDocument();

      // First successful action unlocks the prompt
      act(() => {
        markFirstPwaAction();
      });

      expect(await screen.findByTestId('pwa-install-prompt')).toBeInTheDocument();

      // Dismiss persists for 30 days
      fireEvent.click(screen.getByTestId('pwa-install-dismiss'));
      expect(screen.queryByTestId('pwa-install-prompt')).not.toBeInTheDocument();
      const now = Date.now();
      expect(isDismissedWithinDays(now)).toBe(true);
      expect(
        isDismissedWithinDays(now + (DISMISS_WINDOW_DAYS + 1) * 24 * 60 * 60 * 1000)
      ).toBe(false);

      // Verify dismissal helper & key
      dismissInstallPrompt(1000);
      expect(localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe('1000');

      // Verify iOS Safari instructions render with inline SVG guide
      localStorage.removeItem(INSTALL_DISMISSED_KEY);
      clearCapturedInstallPrompt();
      const iosUa =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: iosUa });
      expect(isIosSafari(iosUa)).toBe(true);
      expect(
        isIosSafari(
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) CriOS/120.0 Mobile/15E148 Safari/604.1'
        )
      ).toBe(false);

      render(
        <MemoryRouter initialEntries={['/donor/dashboard']}>
          <InstallPrompt />
        </MemoryRouter>
      );
      expect(screen.getByTestId('pwa-ios-guide')).toBeInTheDocument();
      expect(screen.getByText(/Share, then Add to Home Screen/i)).toBeInTheDocument();
    } finally {
      cleanupCapture?.();
    }
  });

  it('triggers UpdatePromptBanner on SW update event or newer API appVersion', async () => {
    expect(isNewerAppVersion('1.0.0', '1.0.0')).toBe(false);
    expect(isNewerAppVersion('1.0.0', '1.0.1')).toBe(true);
    expect(isNewerAppVersion('1.0.0+abc1234', '1.0.0+def5678', '1.0.0+abc1234')).toBe(true);

    mockUsePublicConfig.mockReturnValue({
      config: { appVersion: '1.1.0' },
      loading: false,
    });

    const reloadSpy = vi.fn();
    render(<UpdatePromptBanner />);
    expect(await screen.findByTestId('pwa-update-banner')).toBeInTheDocument();
    expect(screen.getByTestId('pwa-reload-btn')).toBeInTheDocument();

    // Simulated waiting SW callback is invoked on Reload click
    act(() => {
      window.dispatchEvent(
        new CustomEvent('pwa-update-available', { detail: { applyUpdate: reloadSpy } })
      );
    });
    fireEvent.click(screen.getByTestId('pwa-reload-btn'));
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    expect(checkApiAppVersion('1.2.0')).toBe(true);
  });

  it('shows OfflineBanner when offline and blocks non-GET axios writes without queuing', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    render(<OfflineBanner />);
    expect(screen.getByTestId('offline-banner')).toBeInTheDocument();
    expect(screen.getByText(/offline/i)).toBeInTheDocument();

    await expect(api.post('/donations', { items: [] })).rejects.toMatchObject({
      isOfflineBlocked: true,
      response: {
        status: 0,
        data: { code: 'OFFLINE_ACTION_BLOCKED' },
      },
    });
  });

  it('clears runtime caches on logout while keeping workbox precache intact', async () => {
    const deleteSpy = vi.fn().mockResolvedValue(true);
    const postMessageSpy = vi.fn();
    const originalCaches = globalThis.caches;
    const originalSw = navigator.serviceWorker;

    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        keys: vi.fn().mockResolvedValue([
          'workbox-precache-v2-http://localhost/',
          'medibridge-ocr-v1',
          'medibridge-fonts-v1',
        ]),
        delete: deleteSpy,
      },
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: { postMessage: postMessageSpy },
      },
    });

    try {
      await clearRuntimeCachesOnLogout();
      expect(postMessageSpy).toHaveBeenCalledWith({ type: 'CLEAR_RUNTIME_CACHES' });
      expect(deleteSpy).toHaveBeenCalledWith('medibridge-ocr-v1');
      expect(deleteSpy).toHaveBeenCalledWith('medibridge-fonts-v1');
      expect(deleteSpy).not.toHaveBeenCalledWith('workbox-precache-v2-http://localhost/');
    } finally {
      Object.defineProperty(globalThis, 'caches', { configurable: true, value: originalCaches });
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: originalSw });
    }
  });
});
