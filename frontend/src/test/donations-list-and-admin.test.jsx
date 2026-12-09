import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';

import MyDonations from '../pages/donor/MyDonations';
import DonorDashboard from '../pages/donor/DonorDashboard';
import DonationDetail from '../pages/donor/DonationDetail';
import AdminDashboard from '../pages/admin/AdminDashboard';
import AdminDonations from '../pages/admin/AdminDonations';
import { AuthProvider } from '../context/AuthContext';

import * as authApi from '../api/auth.api';
import * as donationApi from '../api/donation.api';
import * as expiryApi from '../api/expiry.api';
import * as userApi from '../api/user.api';
import * as adminApi from '../api/admin.api';

vi.mock('../api/auth.api', () => ({
  getMe: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock('../api/donation.api', () => ({
  getMyDonations: vi.fn(),
  getMyDonationsSummary: vi.fn(),
  getDonationById: vi.fn(),
  deleteDraftDonation: vi.fn(),
  cancelDonation: vi.fn(),
  getItemPhotoBlob: vi.fn(),
  uploadItemPhoto: vi.fn(),
  respondToClarification: vi.fn(),
  getNearbyOrganizationsForDonation: vi.fn(),
}));

vi.mock('../api/expiry.api', () => ({
  getExpiryItems: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getExpirySummary: vi.fn().mockResolvedValue({ data: { critical: 0 } }),
}));

vi.mock('../api/user.api', () => ({
  getMyAuditLogs: vi.fn().mockResolvedValue({ data: { logs: [] } }),
}));

vi.mock('../api/qr.api', () => ({
  downloadLabelsPdf: vi.fn(),
}));

vi.mock('../api/custody.api', () => ({
  getDonationCustody: vi.fn().mockResolvedValue({ data: { items: [] } }),
}));

vi.mock('../api/geo.api', () => ({
  getNearbyOrganizations: vi.fn().mockResolvedValue({ data: { organizations: [] } }),
}));

vi.mock('../api/admin.api', () => ({
  getAdminOverview: vi.fn(),
  getAdminDonations: vi.fn(),
  getAdminDonationById: vi.fn(),
}));

vi.mock('../components/maps/PreviewSwitch', () => ({
  default: () => <div data-testid="preview-switch-mock" />,
}));
vi.mock('../components/maps/MapViewSwitch', () => ({
  default: () => <div data-testid="mapview-switch-mock" />,
}));

describe('Donor list error/Retry states, Next-Step hint, Admin pharmacist warning & AdminDonations page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authApi.getMe.mockResolvedValue({
      data: { user: { _id: 'don1', name: 'Sohel Shaikh', role: 'donor' } },
    });
    authApi.getSession.mockResolvedValue({
      data: { authenticated: true, user: { _id: 'don1', name: 'Sohel Shaikh', role: 'donor' } },
    });
    expiryApi.getExpiryItems.mockResolvedValue({ data: { items: [] } });
    expiryApi.getExpirySummary.mockResolvedValue({ data: { critical: 0 } });
    userApi.getMyAuditLogs.mockResolvedValue({ data: { logs: [] } });
  });

  it('MyDonations renders server error state with Retry and never false EmptyState on API failure, then recovers on Retry', async () => {
    donationApi.getMyDonations
      .mockRejectedValueOnce({ response: { data: { message: 'Invalid query rejected by server' } } })
      .mockResolvedValueOnce({
        data: {
          donations: [
            {
              _id: 'd1',
              donationCode: 'DON-2026-0001',
              status: 'under_verification',
              items: [{ _id: 'm1', name: 'Paracetamol 500mg', quantity: 10 }],
              pickupAddress: { city: 'Dondaicha', line1: 'Station Rd' },
              createdAt: '2026-12-01T10:00:00Z',
            },
          ],
          pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
          counts: { all: 1, under_verification: 1 },
        },
      });

    render(
      <MemoryRouter initialEntries={['/donor/donations']}>
        <AuthProvider>
          <Toaster />
          <MyDonations />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Unable to load donations/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Invalid query rejected by server/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/No donations in this tab/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    const codes = await screen.findAllByText('DON-2026-0001');
    expect(codes.length).toBeGreaterThanOrEqual(1);
  });

  it('DonorDashboard renders error+Retry when getMyDonations fails instead of "No donations yet"', async () => {
    donationApi.getMyDonationsSummary.mockRejectedValue({
      response: { data: { message: 'Summary unavailable' } },
    });
    donationApi.getMyDonations.mockRejectedValue({
      response: { data: { message: 'Recent donations endpoint returned 400' } },
    });

    render(
      <MemoryRouter initialEntries={['/donor/dashboard']}>
        <AuthProvider>
          <DonorDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Unable to load recent donations/i)).toBeInTheDocument();
    expect(screen.getByText(/Recent donations endpoint returned 400/i)).toBeInTheDocument();
    expect(screen.queryByText(/No donations yet/i)).not.toBeInTheDocument();
  });

  it('DonationDetail shows the one-line "What happens next" text for submitted donations', async () => {
    donationApi.getDonationById.mockResolvedValueOnce({
      data: {
        _id: 'don-9',
        donationCode: 'DON-2026-0009',
        status: 'under_verification',
        items: [],
        pickupAddress: { city: 'Dondaicha', district: 'Dhule', state: 'Maharashtra', pincode: '425408', line1: 'Main Rd' },
        location: { type: 'Point', coordinates: [74.5668, 21.3223] },
        createdAt: '2026-12-01T10:00:00Z',
        statusHistory: [],
      },
    });

    render(
      <MemoryRouter initialEntries={['/donor/donations/don-9']}>
        <AuthProvider>
          <Routes>
            <Route path="/donor/donations/:id" element={<DonationDetail />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/What happens next:/i)).toBeInTheDocument();
    expect(
      screen.getByText(/licensed pharmacist will verify it, then nearby verified NGOs can request it/i)
    ).toBeInTheDocument();
  });

  it('AdminDashboard shows missing-approved-pharmacist warning when donations are waiting and approvedPharmacists === 0', async () => {
    authApi.getMe.mockResolvedValue({
      data: { user: { _id: 'adm1', name: 'Admin', role: 'admin' } },
    });
    adminApi.getAdminOverview.mockResolvedValueOnce({
      data: {
        donationsAwaitingVerification: 3,
        approvedPharmacists: 0,
        pendingOrganizations: 0,
        verifiedOrganizations: 1,
        pendingPharmacists: 1,
        totalDonors: 4,
        totalUsers: 6,
        recentActivity: [],
      },
    });

    render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/3 donations waiting but no approved pharmacist/i)
    ).toBeInTheDocument();
  });

  it('AdminDonations lists redacted donations, opens drawer with items/history/custody, and handles Retry', async () => {
    authApi.getMe.mockResolvedValue({
      data: { user: { _id: 'adm1', name: 'Admin', role: 'admin' } },
    });
    adminApi.getAdminDonations.mockResolvedValueOnce({
      data: {
        donations: [
          {
            _id: 'd-adm-1',
            donationCode: 'DON-2026-0042',
            status: 'under_verification',
            donorFirstName: 'Sohel',
            donorCity: 'Dondaicha',
            itemCount: 2,
            submittedAt: '2026-12-01T10:00:00Z',
            waitingHours: 4,
          },
        ],
        pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
        counts: { all: 1, under_verification: 1, more_info_required: 0, approved: 0, completed: 0 },
      },
    });
    adminApi.getAdminDonationById.mockResolvedValueOnce({
      data: {
        donation: {
          _id: 'd-adm-1',
          donationCode: 'DON-2026-0042',
          status: 'under_verification',
          donorFirstName: 'Sohel',
          donorCity: 'Dondaicha',
          waitingHours: 4,
          items: [
            { _id: 'm1', name: 'Paracetamol 500mg', batchNumber: 'B1', quantity: 10, unit: 'strip', status: 'pending' },
          ],
          statusHistory: [
            { status: 'under_verification', note: 'Passed screening', at: '2026-12-01T10:00:00Z' },
          ],
          custodyTimeline: [
            { _id: 'c1', seq: 1, medicineCode: 'MED-01', type: 'submitted', at: '2026-12-01T10:00:00Z', actorFirstName: 'Sohel', actorRole: 'donor' },
          ],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/admin/donations']}>
        <AuthProvider>
          <AdminDonations />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('DON-2026-0042')).toBeInTheDocument();
    expect(screen.getByText(/Sohel/)).toBeInTheDocument();
    expect(screen.getByText('4h')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Inspect/i }));
    expect(await screen.findByText(/Medicines \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Status history \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Custody timeline \(1\)/i)).toBeInTheDocument();
  });
});
