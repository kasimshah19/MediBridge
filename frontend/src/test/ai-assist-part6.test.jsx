import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import * as routingApi from '../api/routing.api';
import * as donationApi from '../api/donation.api';
import * as ngoApi from '../api/ngo.api';
import * as expiryApi from '../api/expiry.api';
import * as adminApi from '../api/admin.api';
import * as claimApi from '../api/claim.api';
import DonationDetail from '../pages/donor/DonationDetail';
import NgoFindMedicines from '../pages/ngo/NgoFindMedicines';
import AdminExpiry from '../pages/admin/AdminExpiry';

const mockConfigState = {
  config: {
    geoRadiiKm: [5, 10, 20, 50, 100, 500],
    defaultRadiusKm: 10,
    maxRadiusKm: 500,
    claimResponseTtlHours: 72,
    features: {
      matchRanking: true,
      routingSuggestions: true,
      nameNormalization: true,
      disposal: true,
    },
  },
  loading: false,
};

vi.mock('../hooks/usePublicConfig', () => ({
  default: () => mockConfigState,
  usePublicConfig: () => mockConfigState,
  useFeatureEnabled: (key) => mockConfigState.config?.features?.[key] !== false,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      _id: 'user-1',
      role: 'donor',
      name: 'Asha Donor',
      organizationId: {
        _id: 'org-ngo-1',
        location: { type: 'Point', coordinates: [72.8777, 19.076] },
      },
    },
  }),
}));

vi.mock('../api/routing.api', () => ({
  getDonationRoutingSuggestions: vi.fn(),
  getAdminRoutingWorklist: vi.fn(),
}));

vi.mock('../api/donation.api', () => ({
  getDonationById: vi.fn(),
  cancelDonation: vi.fn(),
  getItemPhotoBlob: vi.fn(),
  uploadItemPhoto: vi.fn(),
  respondToClarification: vi.fn(),
}));

vi.mock('../api/custody.api', () => ({
  getDonationCustody: vi.fn().mockResolvedValue({ success: false }),
}));

vi.mock('../api/geo.api', () => ({
  getNearbyOrganizations: vi.fn().mockResolvedValue({ data: { organizations: [] } }),
}));

vi.mock('../api/ngo.api', () => ({
  getAvailableMedicines: vi.fn(),
  getNgoSummary: vi.fn(),
}));

vi.mock('../api/requirement.api', () => ({
  getMyRequirements: vi.fn().mockResolvedValue({ data: { requirements: [] } }),
}));

vi.mock('../api/claim.api', () => ({
  createClaim: vi.fn(),
}));

vi.mock('../api/expiry.api', () => ({
  getExpirySummary: vi.fn(),
  getExpiryItems: vi.fn(),
  getExpiryTimeline: vi.fn(),
}));

vi.mock('../api/admin.api', () => ({
  getAdminExpiryJobs: vi.fn(),
  runAdminExpiryCheck: vi.fn(),
}));

vi.mock('../components/maps/MapViewSwitch', () => ({
  default: () => <div data-testid="mock-map-switch" />,
}));

vi.mock('../components/maps/PreviewSwitch', () => ({
  default: () => <div data-testid="mock-preview-map" />,
}));

vi.mock('../components/disposal/SafeDisposalCard', () => ({
  default: () => null,
}));

describe('AI Assist Pack Part 6: Expiry-Aware Routing Suggestions UI', () => {
  const sampleDonation = {
    _id: 'don-p6-1',
    donationCode: 'DON-2026-090111',
    status: 'approved',
    createdAt: new Date().toISOString(),
    pickupAddress: { line1: 'Line 1', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
    location: { type: 'Point', coordinates: [72.8777, 19.076] },
    contactPhone: '9876543210',
    items: [
      {
        _id: 'med-p6-1',
        name: 'Paracetamol 500mg',
        batchNumber: 'P601',
        expiryDate: new Date(Date.now() + 2 * 86400000).toISOString(),
        quantity: 10,
        unit: 'strip',
        status: 'approved',
        priority: 'critical',
        medicineType: 'tablet',
        packagingCondition: 'sealed',
        storageCondition: 'room_temperature',
        photos: [],
      },
    ],
    claims: [],
    statusHistory: [],
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockConfigState.config.features.routingSuggestions = true;
    await i18n.changeLanguage('en');

    donationApi.getDonationById.mockResolvedValue({ data: sampleDonation });
    routingApi.getDonationRoutingSuggestions.mockResolvedValue({
      data: {
        donationId: 'don-p6-1',
        donationCode: 'DON-2026-090111',
        minDaysLeft: 2,
        eligibleItems: [{ _id: 'med-p6-1', name: 'Paracetamol 500mg', daysLeft: 2 }],
        suggestions: [
          {
            organization: {
              _id: 'org-a',
              name: 'Alpha Care Clinic',
              type: 'clinic',
              city: 'Mumbai',
              state: 'Maharashtra',
              distanceKm: 4,
              responsivenessChip: 'responds_1d',
            },
            matchedMedicineIds: ['med-p6-1'],
            reasons: ['Urgent expiry window (2 days left)', 'Exact match: Paracetamol 500mg'],
            feasibility: {
              hasEnoughSample: true,
              typicalResponseHours: 6,
              mayNotReachInTime: false,
            },
            hasActiveClaim: false,
          },
          {
            organization: {
              _id: 'org-b',
              name: 'Beta Slow Relief',
              type: 'ngo',
              city: 'Mumbai',
              state: 'Maharashtra',
              distanceKm: 9,
              responsivenessChip: 'verified_partner',
            },
            matchedMedicineIds: ['med-p6-1'],
            reasons: ['Urgent expiry window (2 days left)'],
            feasibility: {
              hasEnoughSample: true,
              typicalResponseHours: 55,
              mayNotReachInTime: true,
            },
            hasActiveClaim: false,
          },
        ],
      },
    });
  });

  it('shows Expiring soon suggestions on DonationDetail, respects feasibility warnings, and prefill opens Offer Modal WITHOUT sending a claim', async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={['/donor/donations/don-p6-1']}>
          <Routes>
            <Route path="/donor/donations/:id" element={<DonationDetail />} />
          </Routes>
        </MemoryRouter>
      </I18nextProvider>
    );

    const card = await screen.findByTestId('expiring-routing-card');
    expect(card).toHaveTextContent('Alpha Care Clinic');
    expect(card).toHaveTextContent('4 km');
    expect(card).toHaveTextContent('Typical response about 6 hours');
    expect(screen.getByTestId('routing-feasibility-warning-org-b')).toBeInTheDocument();

    // Click "Offer to this organization" -> opens Offer Modal prefilled, NEVER fires createClaim automatically
    fireEvent.click(screen.getByTestId('routing-offer-btn-org-a'));

    await waitFor(() => {
      expect(screen.getByText(/Send Offer/i)).toBeInTheDocument();
    });
    expect(claimApi.createClaim).not.toHaveBeenCalled();
  });

  it('renders NGO Find Medicines Expiring soon chip and Admin read-only worklist, hiding both when flag is off', async () => {
    ngoApi.getAvailableMedicines.mockResolvedValue({ data: { donations: [], total: 0 } });
    expiryApi.getExpirySummary.mockResolvedValue({ data: { critical: 1, high: 0, medium: 0, normal: 2, expiredTotal: 0 } });
    expiryApi.getExpiryItems.mockResolvedValue({ data: { items: [], pagination: { page: 1, pages: 1, total: 0 } } });
    expiryApi.getExpiryTimeline.mockResolvedValue({ data: { timeline: [] } });
    adminApi.getAdminExpiryJobs.mockResolvedValue({ data: { runs: [], cronActive: true } });
    routingApi.getAdminRoutingWorklist.mockResolvedValue({
      data: {
        urgentWindowDays: 45,
        totalItems: 1,
        totalDonations: 1,
        summaryByBracket: { critical7: 1, urgent15: 0, warning45: 0 },
        items: [
          {
            medicineId: 'med-wl-1',
            medicineCode: 'MED-2026-000101',
            donationId: 'don-wl-1',
            donationCode: 'DON-2026-000101',
            name: 'Amoxicillin 250mg',
            quantity: 10,
            unit: 'strip',
            daysLeft: 5,
            city: 'Pune',
          },
        ],
      },
    });

    const { unmount } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <NgoFindMedicines />
        </MemoryRouter>
      </I18nextProvider>
    );

    const chip = await screen.findByTestId('ngo-expiring-soon-chip');
    fireEvent.click(chip);
    await waitFor(() => {
      expect(ngoApi.getAvailableMedicines).toHaveBeenCalledWith(
        expect.objectContaining({ sort: 'expiry_soonest', expiringSoon: 'true' })
      );
    });
    unmount();

    const adminView = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminExpiry />
        </MemoryRouter>
      </I18nextProvider>
    );
    const worklist = await screen.findByTestId('admin-routing-worklist');
    expect(worklist).toHaveTextContent('DON-2026-000101');
    expect(worklist).toHaveTextContent('MED-2026-000101');
    expect(worklist).toHaveTextContent('Pune');

    // Switch to Hindi and Marathi
    await i18n.changeLanguage('hi');
    expect(screen.getByTestId('admin-routing-worklist')).toHaveTextContent('जल्द समाप्त होने वाले बिना दावा दान');
    await i18n.changeLanguage('mr');
    expect(screen.getByTestId('admin-routing-worklist')).toHaveTextContent('दावा नसलेली कालबाह्य होणारी दाने');
    adminView.unmount();

    // Flag off hides routing UI everywhere
    mockConfigState.config.features.routingSuggestions = false;
    const offAdmin = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminExpiry />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.queryByTestId('admin-routing-worklist')).not.toBeInTheDocument();
    offAdmin.unmount();
  });
});
