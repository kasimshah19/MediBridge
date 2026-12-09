import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getPublicConfig: vi.fn(),
  getMyDonations: vi.fn(),
  getNearbyOrganizations: vi.fn(),
  createClaim: vi.fn(),
  getMyClaims: vi.fn(),
  getMyTransfers: vi.fn(),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: mocks.getPublicConfig,
}));

vi.mock('../api/donation.api', () => ({
  getMyDonations: mocks.getMyDonations,
}));

vi.mock('../api/geo.api', () => ({
  getNearbyOrganizations: mocks.getNearbyOrganizations,
}));

vi.mock('../api/claim.api', () => ({
  createClaim: mocks.createClaim,
  getMyClaims: mocks.getMyClaims,
  acceptClaim: vi.fn(),
  declineClaim: vi.fn(),
  withdrawClaim: vi.fn(),
  cancelClaim: vi.fn(),
}));

vi.mock('../api/transfer.api', () => ({
  getMyTransfers: mocks.getMyTransfers,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      _id: 'donor-1',
      role: 'donor',
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
    },
  }),
}));

vi.mock('../components/maps/MapViewSwitch', () => ({
  default: () => <div data-testid="mock-map-view" />,
}));

vi.mock('../components/maps/LocationPickerSwitch', () => ({
  default: () => <div data-testid="mock-location-picker" />,
}));

import OfferNextStepsStepper from '../components/matching/OfferNextStepsStepper';
import ClaimCard from '../components/matching/ClaimCard';
import DonorNearby from '../pages/donor/DonorNearby';

const ORG_FIXTURE = {
  _id: 'org-1',
  name: 'Seva Health Charitable Trust',
  type: 'ngo',
  city: 'Mumbai',
  state: 'Maharashtra',
  distanceKm: 4.2,
  description: 'Serving chronic care clinics.',
  servicesOffered: ['free_medicines'],
  openRequirements: [],
  location: { type: 'Point', coordinates: [72.88, 19.08] },
};

describe('Guided Next Steps after Selecting an NGO', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPublicConfig.mockResolvedValue({
      data: {
        geoRadiiKm: [5, 10, 20, 50],
        defaultRadiusKm: 10,
        claimResponseTtlHours: 48,
      },
    });
    mocks.getNearbyOrganizations.mockResolvedValue({
      data: {
        total: 1,
        organizations: [ORG_FIXTURE],
        nearestOrganization: null,
      },
    });
  });

  it('OfferNextStepsStepper reads claimResponseTtlHours from /api/public/config and renders all 6 steps', async () => {
    render(<OfferNextStepsStepper currentStep={1} />);

    expect(await screen.findByText(/NGO accepts or declines within 48 hours/i)).toBeInTheDocument();
    expect(screen.getByText('Send offer')).toBeInTheDocument();
    expect(screen.getByText('Contact details are shared with both sides')).toBeInTheDocument();
    expect(screen.getByText('Meet and hand over')).toBeInTheDocument();
    expect(screen.getByText(/MediBridge does not deliver; you arrange the meeting/i)).toBeInTheDocument();
    expect(screen.getByText('Show the handover QR, NGO confirms each item')).toBeInTheDocument();
    expect(screen.getByText('Receipt and completion')).toBeInTheDocument();
  });

  it('disables "Offer medicines to this NGO" and links to Donate medicines when donor has no donations', async () => {
    mocks.getMyDonations.mockResolvedValue({ data: { donations: [] } });

    render(
      <MemoryRouter>
        <DonorNearby />
      </MemoryRouter>
    );

    const card = await screen.findByText('Seva Health Charitable Trust');
    fireEvent.click(card);

    const offerBtn = await screen.findByRole('button', { name: /Offer medicines to this NGO/i });
    expect(offerBtn).toBeDisabled();
    expect(screen.getByText(/Your donation must be verified by a pharmacist first\./i)).toBeInTheDocument();
    const donateLink = screen.getByRole('link', { name: /Donate medicines/i });
    expect(donateLink).toHaveAttribute('href', '/donor/donate');
  });

  it('disables button with latest donation status & link when donor has only unapproved donation', async () => {
    mocks.getMyDonations.mockResolvedValue({
      data: {
        donations: [
          {
            _id: 'don-pending-1',
            donationCode: 'DON-2026-0091',
            status: 'under_verification',
            items: [],
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <DonorNearby />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByText('Seva Health Charitable Trust'));

    const offerBtn = await screen.findByRole('button', { name: /Offer medicines to this NGO/i });
    expect(offerBtn).toBeDisabled();
    expect(screen.getByText(/Your donation must be verified by a pharmacist first\./i)).toBeInTheDocument();
    expect(screen.getByText(/DON-2026-0091/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View latest donation/i })).toHaveAttribute(
      'href',
      '/donor/donations/don-pending-1'
    );
  });

  it('enables button for approved donation, submits offer, and shows success screen with claim code, deadline, and Step 2 stepper', async () => {
    mocks.getMyDonations.mockResolvedValue({
      data: {
        donations: [
          {
            _id: 'don-app-1',
            donationCode: 'DON-2026-0102',
            status: 'approved',
            pickupAddress: { city: 'Mumbai' },
            items: [
              {
                _id: 'med-1',
                name: 'Paracetamol 500mg',
                batchNumber: 'B123',
                expiryDate: '2027-06-01T00:00:00Z',
                quantity: 10,
                unit: 'strip',
                status: 'approved',
              },
            ],
          },
        ],
      },
    });
    mocks.createClaim.mockResolvedValue({
      data: {
        claim: {
          _id: 'claim-99',
          claimCode: 'CLM-2026-099',
          status: 'pending',
          expiresAt: '2026-12-12T10:30:00Z',
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/donor/nearby']}>
        <Routes>
          <Route path="/donor/nearby" element={<DonorNearby />} />
          <Route path="/donor/matches" element={<div>Matches Route Reached</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByText('Seva Health Charitable Trust'));

    const offerBtn = await screen.findByRole('button', { name: /Offer medicines to this NGO/i });
    expect(offerBtn).toBeEnabled();
    fireEvent.click(offerBtn);

    const submitBtn = await screen.findByRole('button', { name: /Send Medicine Offer/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mocks.createClaim).toHaveBeenCalledWith(
        expect.objectContaining({
          donationId: 'don-app-1',
          organizationId: 'org-1',
          medicineIds: ['med-1'],
        })
      );
    });

    expect(await screen.findByText('CLM-2026-099')).toBeInTheDocument();
    expect(screen.getByText(/Your offer was sent to Seva Health Charitable Trust/i)).toBeInTheDocument();
    expect(screen.getByText(/Response deadline:/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Find another NGO/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View my matches/i })).toBeInTheDocument();

    const step2Items = screen.getAllByText(/NGO accepts or declines within 48 hours/i);
    expect(step2Items.length).toBeGreaterThanOrEqual(1);
    const activeSteps = document.querySelectorAll('[aria-current="step"]');
    expect(Array.from(activeSteps).some((el) => el.textContent?.includes('48 hours'))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /View my matches/i }));
    expect(await screen.findByText('Matches Route Reached')).toBeInTheDocument();
  });

  it('ClaimCard highlights lifecycle states and shows clear next-action buttons on /donor/matches', async () => {
    const baseClaim = {
      _id: 'c1',
      claimCode: 'CLM-101',
      initiatedBy: 'donor',
      organizationId: { name: 'Care Clinic', type: 'ngo', city: 'Mumbai' },
      donationId: { _id: 'd1', donationCode: 'DON-1' },
      itemsSnapshot: [{ name: 'Dolo 650', quantity: 5, unit: 'strip' }],
    };

    const { rerender } = render(
      <MemoryRouter>
        <ClaimCard claim={{ ...baseClaim, status: 'pending' }} userRole="donor" />
      </MemoryRouter>
    );
    expect(await screen.findByText(/NGO accepts or declines within 48 hours/i)).toBeInTheDocument();
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('48 hours');

    rerender(
      <MemoryRouter>
        <ClaimCard
          claim={{ ...baseClaim, status: 'accepted' }}
          transfer={{ _id: 'tr-1', status: 'scheduled' }}
          userRole="donor"
          onViewHandover={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Show the handover QR');
    expect(screen.getByRole('button', { name: /View contact details/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Generate handover QR/i })).toHaveAttribute(
      'href',
      '/donor/handovers/tr-1'
    );

    rerender(
      <MemoryRouter>
        <ClaimCard
          claim={{ ...baseClaim, status: 'accepted' }}
          transfer={{ _id: 'tr-1', status: 'completed' }}
          userRole="donor"
          onViewHandover={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: /View receipt & completion/i })).toHaveAttribute(
      'href',
      '/donor/handovers/tr-1'
    );

    rerender(
      <MemoryRouter>
        <ClaimCard claim={{ ...baseClaim, status: 'declined' }} userRole="donor" />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: /Choose another NGO/i })).toHaveAttribute('href', '/donor/nearby');

    rerender(
      <MemoryRouter>
        <ClaimCard claim={{ ...baseClaim, status: 'expired' }} userRole="donor" />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: /Choose another NGO/i })).toHaveAttribute('href', '/donor/nearby');
  });
});
