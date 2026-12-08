export const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:5055/api';
export const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@medibridge.local';
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'Admin@12345';

/**
 * Valid 1x1 PNG buffer passing file-type magic bytes and Sharp decoding.
 */
export const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360606060000000050001a5f645400000000049454e44ae426082',
  'hex'
);

export const uniqueTag = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

export async function loginViaApi(request, email, password) {
  const res = await request.post(`${API_URL}/auth/login`, {
    data: { email, password },
  });
  const body = await res.json();
  if (!res.ok()) {
    throw new Error(`API login failed (${res.status()}) for ${email}: ${body.message || ''}`);
  }
  return {
    token: body.data.token,
    user: body.data.user,
  };
}

export async function registerUserViaApi(request, payload) {
  const res = await request.post(`${API_URL}/auth/register`, { data: payload });
  const body = await res.json();
  if (!res.ok()) {
    throw new Error(`API register failed (${res.status()}): ${body.message || JSON.stringify(body)}`);
  }
  return {
    token: body.data.token,
    user: body.data.user,
  };
}

export async function loginInBrowser(page, email, password) {
  if (page.url().startsWith('http')) {
    await page.context().clearCookies();
    await page.evaluate(() => {
      try {
        sessionStorage.clear();
        localStorage.clear();
      } catch {}
    });
  }
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: /Sign In/i }).click();
}
