import { test, expect } from '@playwright/test';
import { API_URL, BASE_URL, loginInBrowser, registerUserViaApi, uniqueTag } from '../helpers/e2eHelper.js';

test.describe('Part 3 E2E: Profile Notifications Tab, Web Push Subscription & Logout Cleanup', () => {
  test('subscribes on user click with mocked PushManager/Notification, persists categories & digest, removes device on logout, and handles denied state', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(90000);
    const tag = uniqueTag('p3push');
    const donorEmail = `${tag}.donor@example.com`;
    await registerUserViaApi(page.request, {
      name: `Push Donor ${tag}`,
      email: donorEmail,
      phone: '9876543210',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Pune',
    });

    // Install Web Push + Notification mock before page navigation,
    // tracking requestPermission calls so we assert zero auto-prompting.
    await context.addInitScript(() => {
      window.__mbPushEvents = {
        requestPermissionCalls: 0,
        subscribeCalls: 0,
        unsubscribeCalls: 0,
        mockSub: null,
      };

      const fakeSubscription = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/e2e-mock-device-token',
        toJSON() {
          return {
            endpoint: 'https://fcm.googleapis.com/fcm/send/e2e-mock-device-token',
            keys: {
              p256dh: 'BOr7E2eMockP256dhKeyValue0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123',
              auth: 'MockAuthSecretKey012345',
            },
          };
        },
        async unsubscribe() {
          window.__mbPushEvents.unsubscribeCalls += 1;
          window.__mbPushEvents.mockSub = null;
          return true;
        },
      };

      if (!window.PushManager) {
        window.PushManager = function MockPushManager() {};
      }

      Object.defineProperty(window, 'Notification', {
        configurable: true,
        writable: true,
        value: {
          permission: 'default',
          async requestPermission() {
            window.__mbPushEvents.requestPermissionCalls += 1;
            this.permission = 'granted';
            return 'granted';
          },
        },
      });

      const originalGetRegistration = navigator.serviceWorker?.getRegistration?.bind(
        navigator.serviceWorker
      );
      if (navigator.serviceWorker) {
        navigator.serviceWorker.getRegistration = async () => {
          const realReg = originalGetRegistration
            ? await originalGetRegistration().catch(() => null)
            : null;
          const reg = realReg || {};
          Object.defineProperty(reg, 'pushManager', {
            configurable: true,
            get() {
              return {
                async getSubscription() {
                  return window.__mbPushEvents.mockSub;
                },
                async subscribe() {
                  window.__mbPushEvents.subscribeCalls += 1;
                  window.__mbPushEvents.mockSub = fakeSubscription;
                  return fakeSubscription;
                },
              };
            },
          });
          return reg;
        };
      }
    });

    // Clear API-set session cookie so initScript + UI login execute cleanly on initial navigation
    await context.clearCookies();
    await loginInBrowser(page, donorEmail, 'Password123!');
    await page.waitForURL((u) => u.pathname.includes('/donor/'), { timeout: 20000 });

    // Never auto-prompts on load
    const callsBeforeTab = await page.evaluate(() => window.__mbPushEvents.requestPermissionCalls);
    expect(callsBeforeTab).toBe(0);

    // Open Profile -> Notifications tab
    await page.goto('/profile?tab=notifications');
    await expect(page.getByTestId('notifications-settings-tab')).toBeVisible();
    await expect(page.getByTestId('push-settings-card')).toBeVisible();

    const callsOnOpen = await page.evaluate(() => window.__mbPushEvents.requestPermissionCalls);
    expect(callsOnOpen).toBe(0);

    // Click "Enable notifications on this device" -> prompts & registers subscription on backend
    const subscribePromise = page.waitForResponse(
      (res) => res.url().includes('/api/push/subscribe') && res.request().method() === 'POST'
    );
    await page.getByTestId('enable-push-btn').click();
    const subResp = await subscribePromise;
    expect(subResp.status()).toBe(201);

    await expect(page.getByTestId('push-enabled-banner')).toBeVisible();
    await expect(page.getByTestId('push-devices-list')).toBeVisible();

    const callsAfterClick = await page.evaluate(() => window.__mbPushEvents.requestPermissionCalls);
    expect(callsAfterClick).toBe(1);

    // Toggle Daily email digest -> persists on backend
    const patchPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/users/me/notification-preferences') &&
        res.request().method() === 'PATCH'
    );
    await page.getByTestId('email-digest-toggle').click();
    const patchResp = await patchPromise;
    expect(patchResp.status()).toBe(200);
    const patchJson = await patchResp.json();
    expect(patchJson.data.notificationPrefs.emailDigest.enabled).toBe(true);

    // Transactional email toggle remains locked/disabled
    await expect(page.getByTestId('transactional-email-toggle')).toBeDisabled();

    // Logout must pass pushEndpoint so backend removes THIS device's subscription
    const logoutPromise = page.waitForResponse(
      (res) => res.url().includes('/api/auth/logout') && res.request().method() === 'POST'
    );
    await page.getByRole('button', { name: /Sign out/i }).first().click();
    const logoutResp = await logoutPromise;
    expect(logoutResp.status()).toBe(200);
    const logoutBody = logoutResp.request().postDataJSON();
    expect(logoutBody?.pushEndpoint).toBe('https://fcm.googleapis.com/fcm/send/e2e-mock-device-token');

    // Fresh isolated context with permission=denied: verify blocked banner + 0 registered devices remaining
    const deniedContext = await browser.newContext({ baseURL: BASE_URL });
    await deniedContext.addInitScript(() => {
      if (!window.PushManager) {
        window.PushManager = function MockPushManager() {};
      }
      Object.defineProperty(window, 'Notification', {
        configurable: true,
        writable: true,
        value: {
          permission: 'denied',
          requestPermission: async () => 'denied',
        },
      });
    });
    const deniedPage = await deniedContext.newPage();
    await loginInBrowser(deniedPage, donorEmail, 'Password123!');
    await deniedPage.waitForURL((u) => u.pathname.includes('/donor/'), { timeout: 20000 });
    await deniedPage.goto('/profile?tab=notifications');
    await expect(deniedPage.getByTestId('push-denied-banner')).toBeVisible();

    const devicesCount = await deniedPage.evaluate(async (apiUrl) => {
      const r = await fetch(`${apiUrl}/push/devices`, { credentials: 'include' });
      const data = await r.json();
      return data?.data?.devices?.length ?? -1;
    }, API_URL);
    expect(devicesCount).toBe(0);
    await deniedContext.close();
  });
});
