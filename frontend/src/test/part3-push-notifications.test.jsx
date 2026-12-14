import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import NotificationsSettingsTab from '../components/pwa/NotificationsSettingsTab';
import * as userApi from '../api/user.api';
import * as pushApi from '../api/push.api';

const mockUsePublicConfig = vi.hoisted(() => vi.fn());

vi.mock('../hooks/usePublicConfig', () => ({
  __esModule: true,
  usePublicConfig: mockUsePublicConfig,
}));

vi.mock('../api/user.api', () => ({
  __esModule: true,
  getNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
}));

vi.mock('../api/push.api', () => ({
  __esModule: true,
  subscribePush: vi.fn(),
  unsubscribePush: vi.fn(),
  listPushDevices: vi.fn(),
  deletePushDevice: vi.fn(),
}));

describe('Part 3 Frontend: NotificationsSettingsTab & Web Push UI states', () => {
  const originalUserAgent = navigator.userAgent;
  const originalNotification = globalThis.Notification;
  const originalPushManager = globalThis.PushManager;
  const originalServiceWorker = navigator.serviceWorker;
  const originalStandalone = navigator.standalone;

  const basePrefs = {
    push: {
      enabled: false,
      categories: ['match', 'handover', 'verification', 'expiry', 'safety', 'system'],
    },
    emailDigest: { enabled: false, frequency: 'daily' },
    transactionalEmail: true,
    quietHours: { enabled: true, startHour: 22, endHour: 7 },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');

    mockUsePublicConfig.mockReturnValue({
      config: {
        features: { push: true },
        vapidPublicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8',
      },
      loading: false,
    });

    userApi.getNotificationPreferences.mockResolvedValue({
      data: { notificationPrefs: structuredClone(basePrefs) },
    });
    userApi.updateNotificationPreferences.mockImplementation(async (patch) => ({
      data: {
        notificationPrefs: {
          ...structuredClone(basePrefs),
          ...patch,
          push: { ...basePrefs.push, ...(patch.push || {}) },
          emailDigest: { ...basePrefs.emailDigest, ...(patch.emailDigest || {}) },
          quietHours: { ...basePrefs.quietHours, ...(patch.quietHours || {}) },
        },
      },
    }));
    pushApi.listPushDevices.mockResolvedValue({ data: { devices: [] } });
    pushApi.subscribePush.mockResolvedValue({
      data: {
        device: {
          id: 'dev-1',
          browserLabel: 'Chrome on Windows',
          language: 'en',
          createdAt: '2026-06-01T10:00:00Z',
          currentDevice: true,
        },
      },
    });
    pushApi.deletePushDevice.mockResolvedValue({ data: { removedId: 'dev-other' } });

    // Default supported browser state with permission = default (no auto-prompt on mount!)
    const mockSub = {
      endpoint: 'https://push.example/sub-1',
      toJSON: () => ({
        endpoint: 'https://push.example/sub-1',
        keys: { p256dh: 'k1', auth: 'a1' },
      }),
      unsubscribe: vi.fn().mockResolvedValue(true),
    };
    const mockReg = {
      pushManager: {
        getSubscription: vi.fn().mockResolvedValue(null),
        subscribe: vi.fn().mockResolvedValue(mockSub),
      },
    };

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue(mockReg),
        ready: Promise.resolve(mockReg),
      },
    });
    globalThis.PushManager = function MockPushManager() {};
    globalThis.Notification = {
      permission: 'default',
      requestPermission: vi.fn().mockImplementation(async () => {
        globalThis.Notification.permission = 'granted';
        return 'granted';
      }),
    };
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: originalUserAgent });
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: originalStandalone });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: originalServiceWorker });
    globalThis.Notification = originalNotification;
    globalThis.PushManager = originalPushManager;
  });

  it('hides push controls completely when VAPID / push feature is disabled', async () => {
    mockUsePublicConfig.mockReturnValue({
      config: { features: { push: false }, vapidPublicKey: null },
      loading: false,
    });

    render(
      <MemoryRouter>
        <NotificationsSettingsTab />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByTestId('email-digest-toggle')).toBeTruthy());
    expect(screen.queryByTestId('push-settings-card')).toBeNull();
    expect(screen.getByTestId('transactional-email-toggle').disabled).toBe(true);
  });

  it('never calls Notification.requestPermission on mount and subscribes only on user button click', async () => {
    render(
      <MemoryRouter>
        <NotificationsSettingsTab />
      </MemoryRouter>
    );

    const enableBtn = await screen.findByTestId('enable-push-btn');
    expect(globalThis.Notification.requestPermission).not.toHaveBeenCalled();

    fireEvent.click(enableBtn);

    await waitFor(() => expect(globalThis.Notification.requestPermission).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(pushApi.subscribePush).toHaveBeenCalledTimes(1));
    expect(userApi.updateNotificationPreferences).toHaveBeenCalledWith(
      expect.objectContaining({ push: expect.objectContaining({ enabled: true }) })
    );
  });

  it('shows blocked-permission instructions when Notification.permission is denied', async () => {
    globalThis.Notification.permission = 'denied';

    render(
      <MemoryRouter>
        <NotificationsSettingsTab />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('push-denied-banner')).toBeTruthy();
    expect(screen.queryByTestId('enable-push-btn')).toBeNull();
  });

  it('shows iOS Safari Add to Home Screen guidance when opened outside standalone mode on iOS', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    });
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: false });

    render(
      <MemoryRouter>
        <NotificationsSettingsTab />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('push-ios-guidance')).toBeTruthy();
  });

  it('shows unsupported banner when PushManager is unavailable, allows removing devices, and renders in hi/mr', async () => {
    delete globalThis.PushManager;
    pushApi.listPushDevices.mockResolvedValue({
      data: {
        devices: [
          {
            id: 'dev-other',
            browserLabel: 'Firefox on Linux',
            language: 'hi',
            createdAt: '2026-06-01T10:00:00Z',
            currentDevice: false,
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <NotificationsSettingsTab />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('push-unsupported-banner')).toBeTruthy();
    const removeBtn = await screen.findByTestId('remove-device-btn-dev-other');
    fireEvent.click(removeBtn);
    await waitFor(() => expect(pushApi.deletePushDevice).toHaveBeenCalledWith('dev-other'));

    // Toggle daily email digest
    fireEvent.click(screen.getByTestId('email-digest-toggle'));
    await waitFor(() =>
      expect(userApi.updateNotificationPreferences).toHaveBeenCalledWith({
        emailDigest: { enabled: true, frequency: 'daily' },
      })
    );

    // Switch to Hindi and confirm localized text updates without reload
    await i18n.changeLanguage('hi');
    await waitFor(() =>
      expect(screen.getByText(i18n.getResource('hi', 'auth', 'profile.notifications.digestTitle'))).toBeTruthy()
    );
  });
});
