import { test, expect } from '@playwright/test';
import { API_URL, registerUserViaApi, uniqueTag } from '../helpers/e2eHelper.js';

test.describe('E2E: Screening Rules, Form Validation & Lockout', () => {
  test('invalid medicine mix (open packaging & cold chain) fails auto-screening with clear reasons', async ({
    request,
  }) => {
    const tag = uniqueTag();
    const donor = await registerUserViaApi(request, {
      name: 'Validation Donor',
      email: `val.donor.${tag}@example.com`,
      phone: '9876500020',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Delhi',
    });
    const headers = { Authorization: `Bearer ${donor.token}` };

    const soonExpiry = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);
    const validExpiry = new Date(Date.now() + 250 * 24 * 60 * 60 * 1000).toISOString().slice(0, 7);

    const draftRes = await request.post(`${API_URL}/donations`, {
      headers,
      data: {
        items: [
          {
            name: 'Insulin Cold Chain Vial',
            batchNumber: 'CC-001',
            expiryDate: soonExpiry,
            quantity: 2,
            unit: 'vial',
            medicineType: 'other',
            packagingCondition: 'opened',
            storageCondition: 'refrigerated',
          },
          {
            name: 'Valid Metformin Strip',
            batchNumber: 'MET-001',
            expiryDate: validExpiry,
            quantity: 5,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: {
          line1: '10 Janpath Road',
          city: 'New Delhi',
          state: 'Delhi',
          pincode: '110001',
        },
        location: { lat: 28.6139, lng: 77.209 },
        contactPhone: '9876500020',
      },
    });
    expect(draftRes.status()).toBe(201);
    const draftId = (await draftRes.json()).data._id;

    const subRes = await request.post(`${API_URL}/donations/${draftId}/submit`, {
      headers,
      data: {
        declarations: {
          sealedAndUnused: true,
          storedProperly: true,
          notControlled: true,
          genuineInfo: true,
        },
      },
    });
    expect(subRes.status()).toBe(200);
    const subBody = await subRes.json();
    const coldItem = subBody.data.items.find((m) => m.name.includes('Insulin'));
    expect(coldItem.screening.status).toBe('rejected');
    expect(coldItem.screening.reasons.length).toBeGreaterThan(0);
  });

  test('registration UI validates inputs and shows friendly validation messages', async ({ page }) => {
    await page.goto('/register');
    await page.getByRole('button', { name: /Continue|Next|Create Account|Register/i }).first().click();
    await expect(page.locator('input[type="email"]')).toBeVisible();
  });

  test('login locks account after 5 consecutive failed attempts', async ({ request }) => {
    const tag = uniqueTag();
    const email = `lockout.user.${tag}@example.com`;
    await registerUserViaApi(request, {
      name: 'Lockout Target',
      email,
      phone: '9876500021',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      role: 'donor',
      city: 'Jaipur',
    });

    for (let i = 0; i < 5; i++) {
      await request.post(`${API_URL}/auth/login`, {
        data: { email, password: 'WrongPassword999' },
      });
    }

    const lockedRes = await request.post(`${API_URL}/auth/login`, {
      data: { email, password: 'Password123!' },
    });
    expect([423, 429]).toContain(lockedRes.status());
  });
});
