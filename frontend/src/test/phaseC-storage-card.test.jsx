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

vi.mock('recharts', () => {
  const Box = ({ children }) => <div>{children}</div>;
  return {
    ResponsiveContainer: ({ children }) => <div data-testid="storage-growth-chart">{children}</div>,
    AreaChart: Box,
    Area: Box,
    XAxis: Box,
    YAxis: Box,
    CartesianGrid: Box,
    Tooltip: Box,
  };
});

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

describe('Phase C Step 6: AdminDashboard Atlas M0 Storage Visibility Card', () => {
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
    forecastApi.getAdminForecastSummary.mockResolvedValue({
      data: { status: 'ready', medicinesWithSufficientData: 2 },
    });
  });

  it('renders Atlas M0 512 MB storage bar, GridFS stats, Healthy badge, and clean empty states without fake numbers', async () => {
    adminApi.getAdminSystemStorage.mockResolvedValue({
      data: {
        quotaBytes: 512 * 1024 * 1024,
        quotaMb: 512,
        thresholds: { warnPercent: 70, criticalPercent: 85 },
        usedBytes: 42 * 1024 * 1024,
        usedMb: 42,
        remainingBytes: 470 * 1024 * 1024,
        usagePercent: 8.2,
        tier: 'ok',
        indexBytes: 3.5 * 1024 * 1024,
        gridfs: { filesCount: 18, dataBytes: 12 * 1024 * 1024 },
        ttlIndexes: [{ collection: 'idempotencykeys', field: 'expiresAt', expireAfterSeconds: 0 }],
        history: [],
        topCollections: [],
        estimatedDaysUntilFull: null,
        growthBytesPerDay: null,
        photos: {
          donationsCount: 3,
          avgPhotoBytes: null,
          estimatedMoreDonations: null,
        },
        failuresSummary: {
          failedJobsLast7d: 0,
          failedOutboxCount: 0,
        },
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
    expect(screen.queryByTestId('storage-growth-chart')).not.toBeInTheDocument();
    expect(
      screen.getByText('Not enough data yet — daily snapshots build this trend chart automatically.')
    ).toBeInTheDocument();
    expect(screen.getByText('0 failed jobs (7d) · 0 failed outbox')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\bNaN\b|\bundefined\b/);
  });

  it('renders growth chart, top collections, days left, and photo donation capacity when data exists', async () => {
    adminApi.getAdminSystemStorage.mockResolvedValue({
      data: {
        quotaBytes: 512 * 1024 * 1024,
        quotaMb: 512,
        thresholds: { warnPercent: 70, criticalPercent: 85 },
        usedBytes: 128 * 1024 * 1024,
        usedMb: 128,
        remainingBytes: 384 * 1024 * 1024,
        usagePercent: 25,
        tier: 'ok',
        indexBytes: 8 * 1024 * 1024,
        gridfs: { filesCount: 40, dataBytes: 80 * 1024 * 1024 },
        ttlIndexes: [{ collection: 'jobruns', field: 'createdAt', expireAfterSeconds: 7776000 }],
        history: [
          { date: '2026-12-24', totalBytes: 110 * 1024 * 1024, usedMb: 110 },
          { date: '2026-12-25', totalBytes: 113 * 1024 * 1024, usedMb: 113 },
          { date: '2026-12-26', totalBytes: 116 * 1024 * 1024, usedMb: 116 },
          { date: '2026-12-27', totalBytes: 119 * 1024 * 1024, usedMb: 119 },
          { date: '2026-12-28', totalBytes: 122 * 1024 * 1024, usedMb: 122 },
          { date: '2026-12-29', totalBytes: 125 * 1024 * 1024, usedMb: 125 },
          { date: '2026-12-30', totalBytes: 128 * 1024 * 1024, usedMb: 128 },
        ],
        topCollections: [
          { name: 'medicines', count: 45, avgObjSize: 920, totalBytes: 256 * 1024 },
        ],
        estimatedDaysUntilFull: 128,
        growthBytesPerDay: 3 * 1024 * 1024,
        photos: {
          donationsCount: 20,
          avgPhotoBytes: 98304,
          estimatedMoreDonations: 640,
        },
        lastSnapshotJob: {
          startedAt: '2026-12-30T00:10:00Z',
          status: 'success',
        },
        failuresSummary: {
          failedJobsLast7d: 0,
          failedOutboxCount: 0,
        },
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
      expect(screen.getByTestId('storage-growth-chart')).toBeInTheDocument();
    });

    expect(screen.getByText('~128 days')).toBeInTheDocument();
    expect(screen.getByText('~640 more donations fit')).toBeInTheDocument();
    expect(screen.getByText('Avg compressed photo: 96 KB')).toBeInTheDocument();
    expect(screen.getByText('medicines')).toBeInTheDocument();
    expect(screen.getByText('256 KB')).toBeInTheDocument();
    const backupLink = screen.getByRole('link', {
      name: 'Weekly encrypted backup via GitHub Actions',
    });
    expect(backupLink).toHaveAttribute(
      'href',
      expect.stringContaining('.github/workflows/backup.yml')
    );
  });

  it('renders critical alert banner, remedies list, and failed job counts', async () => {
    adminApi.getAdminSystemStorage.mockResolvedValue({
      data: {
        quotaBytes: 512 * 1024 * 1024,
        quotaMb: 512,
        thresholds: { warnPercent: 70, criticalPercent: 85 },
        usedBytes: 460 * 1024 * 1024,
        usedMb: 460,
        usagePercent: 89.8,
        tier: 'critical',
        indexBytes: 18 * 1024 * 1024,
        gridfs: { filesCount: 150, dataBytes: 220 * 1024 * 1024 },
        ttlIndexes: [],
        remedies: ['purge_read_notifications', 'compress_photos'],
        failuresSummary: {
          failedJobsLast7d: 2,
          failedOutboxCount: 1,
        },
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
      expect(screen.getByText('Near quota limit')).toBeInTheDocument();
    });

    expect(screen.getByText('Recommended manual actions (nothing is auto-deleted):')).toBeInTheDocument();
    expect(
      screen.getByText('Verify older read notifications are purged (NOTIFICATION_RETENTION_DAYS).')
    ).toBeInTheDocument();
    expect(screen.getByText('2 failed jobs (7d) · 1 failed outbox')).toBeInTheDocument();
  });

  it('renders warning tier badge in Hindi and Marathi without NaN or missing keys', async () => {
    adminApi.getAdminSystemStorage.mockResolvedValue({
      data: {
        quotaBytes: 512 * 1024 * 1024,
        quotaMb: 512,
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
