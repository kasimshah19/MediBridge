import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminDashboard from '../pages/admin/AdminDashboard';
import { AuthProvider } from '../context/AuthContext';
import i18n from '../i18n';
import * as authApi from '../api/auth.api';
import * as adminApi from '../api/admin.api';
import * as expiryApi from '../api/expiry.api';
import * as forecastApi from '../api/forecast.api';

vi.mock('../api/auth.api', () => ({
  getMe: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock('../api/admin.api', () => ({
  getAdminOverview: vi.fn(),
  getAdminSystemStorage: vi.fn(),
}));

vi.mock('../api/expiry.api', () => ({
  getExpirySummary: vi.fn(),
}));

vi.mock('../api/forecast.api', () => ({
  getAdminForecastSummary: vi.fn(),
}));

describe('Phase C Step 5: AdminDashboard Atlas M0 Storage Visibility Card', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    authApi.getSession.mockResolvedValue({
      data: {
        authenticated: true,
        user: { _id: 'adm1', name: 'Platform Admin', role: 'admin', approvalStatus: 'approved' },
      },
    });
    adminApi.getAdminOverview.mockResolvedValue({
      data: {
        donationsAwaitingVerification: 2,
        approvedPharmacists: 1,
        pendingOrganizations: 0,
        verifiedOrganizations: 3,
        pendingPharmacists: 0,
        overdueReviews: 0,
        highRiskAwaitingReview: 0,
        totalDonors: 10,
        totalUsers: 15,
        recentActivity: [],
      },
    });
    expiryApi.getExpirySummary.mockResolvedValue({ data: { critical: 0 } });
    forecastApi.getAdminForecastSummary.mockResolvedValue({ data: { status: 'ready', medicinesWithSufficientData: 2 } });
  });

  it('renders Atlas M0 512 MB storage bar, GridFS stats, and Healthy badge', async () => {
    adminApi.getAdminSystemStorage.mockResolvedValue({
      data: {
        quotaBytes: 512 * 1024 * 1024,
        quotaMb: 512,
        usedBytes: 42 * 1024 * 1024,
        usedMb: 42,
        remainingBytes: 470 * 1024 * 1024,
        usagePercent: 8.2,
        tier: 'ok',
        indexBytes: 3.5 * 1024 * 1024,
        gridfs: { filesCount: 18, dataBytes: 12 * 1024 * 1024 },
        ttlIndexes: [{ collection: 'idempotencyrecords', field: 'expiresAt', expireAfterSeconds: 0 }],
      },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Database storage capacity (Atlas M0)')).toBeInTheDocument();
    });

    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '8.2');
    expect(screen.getByText('Healthy')).toBeInTheDocument();
    expect(screen.getByText('42 MB / 512 MB (8.2%)')).toBeInTheDocument();
    expect(screen.getByText('GridFS media: 18 files (12 MB)')).toBeInTheDocument();
    expect(screen.getByText('1 TTL auto-cleanup indexes active')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\bNaN\b|\bundefined\b/);
  });

  it('renders warning tier badge in Hindi and Marathi without NaN or missing keys', async () => {
    adminApi.getAdminSystemStorage.mockResolvedValue({
      data: {
        quotaBytes: 512 * 1024 * 1024,
        quotaMb: 512,
        usedBytes: 384 * 1024 * 1024,
        usedMb: 384,
        usagePercent: 75,
        tier: 'warning',
        indexBytes: 16 * 1024 * 1024,
        gridfs: { filesCount: 95, dataBytes: 128 * 1024 * 1024 },
        ttlIndexes: [],
      },
    });

    for (const lng of ['hi', 'mr']) {
      await i18n.changeLanguage(lng);
      const { unmount } = render(
        <MemoryRouter>
          <AuthProvider>
            <AdminDashboard />
          </AuthProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75');
      });

      const body = document.body.textContent || '';
      expect(body).not.toMatch(/\bNaN\b|\bundefined\b|dashboard\.storage\./);
      unmount();
    }
  });
});
