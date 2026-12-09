import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const ALL_RADII = [5, 10, 20, 50, 100, 150, 200, 300, 400, 500];

const mocks = vi.hoisted(() => ({
  getPublicConfig: vi.fn().mockResolvedValue({
    data: {
      geoRadiiKm: [5, 10, 20, 50, 100, 150, 200, 300, 400, 500],
      defaultRadiusKm: 10,
      maxRadiusKm: 500,
    },
  }),
  getNearbyOrganizations: vi.fn(),
  getMyDonations: vi.fn().mockResolvedValue({ data: { donations: [] } }),
  getAvailableMedicines: vi.fn(),
  getMyRequirements: vi.fn().mockResolvedValue({ data: { requirements: [] } }),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: mocks.getPublicConfig,
}));

vi.mock('../api/geo.api', () => ({
  getNearbyOrganizations: mocks.getNearbyOrganizations,
}));

vi.mock('../api/donation.api', () => ({
  getMyDonations: mocks.getMyDonations,
}));

vi.mock('../api/ngo.api', () => ({
  getAvailableMedicines: mocks.getAvailableMedicines,
}));

vi.mock('../api/requirement.api', () => ({
  getMyRequirements: mocks.getMyRequirements,
}));

vi.mock('../api/claim.api', () => ({
  createClaim: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      _id: 'user-1',
      role: 'donor',
      location: { type: 'Point', coordinates: [72.8777, 19.076] },
    },
  }),
}));

vi.mock('../components/maps/MapViewSwitch', () => ({
  default: ({ radiusKm, markers = [] }) => (
    <div data-testid="mock-map-view" data-radius={radiusKm} data-count={markers.length} />
  ),
}));

vi.mock('../components/maps/LocationPickerSwitch', () => ({
  default: () => <div data-testid="mock-location-picker" />,
}));

import RadiusSelector from '../components/matching/RadiusSelector';
import DonorNearby from '../pages/donor/DonorNearby';
import NgoFindMedicines from '../pages/ngo/NgoFindMedicines';

describe('Extended 500 km Radius UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPublicConfig.mockResolvedValue({
      data: {
        geoRadiiKm: ALL_RADII,
        defaultRadiusKm: 10,
        maxRadiusKm: 500,
      },
    });
  });

  it('RadiusSelector renders all 10 config radii with 44px touch targets, horizontal mobile scroll, aria-pressed, and click selection', async () => {
    const onChange = vi.fn();
    render(<RadiusSelector value={10} onChange={onChange} />);

    const group = await screen.findByRole('group', { name: /Search radius/i });
    expect(group.className).toContain('overflow-x-auto');
    expect(group.className).toContain('sm:flex-wrap');

    for (const r of ALL_RADII) {
      const btn = await screen.findByRole('button', { name: `${r} km` });
      expect(btn.className).toContain('min-h-[44px]');
      expect(btn).toHaveAttribute('aria-pressed', r === 10 ? 'true' : 'false');
    }

    fireEvent.click(screen.getByRole('button', { name: '500 km' }));
    expect(onChange).toHaveBeenCalledWith(500);
  });

  it('DonorNearby defaults to 10 km, renders nearestOrganization hint and one-click Search next radius button', async () => {
    mocks.getNearbyOrganizations.mockImplementation(async (params) => {
      if (Number(params.radiusKm) < 100) {
        return {
          data: {
            total: 0,
            organizations: [],
            nearestOrganization: {
              name: 'Sahyadri Health Trust',
              type: 'ngo',
              city: 'Pune',
              state: 'Maharashtra',
              distanceKm: 87.3,
            },
          },
        };
      }
      return {
        data: {
          total: 1,
          organizations: [
            {
              _id: 'org-pune-1',
              name: 'Sahyadri Health Trust',
              type: 'ngo',
              city: 'Pune',
              state: 'Maharashtra',
              distanceKm: 87.3,
              location: { type: 'Point', coordinates: [73.8567, 18.5204] },
            },
          ],
          nearestOrganization: null,
        },
      };
    });

    render(
      <MemoryRouter>
        <DonorNearby />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.getNearbyOrganizations).toHaveBeenCalledWith(
        expect.objectContaining({ radiusKm: 10 })
      );
    });

    expect(await screen.findByText(/No verified organizations within 10 km\./i)).toBeInTheDocument();
    expect(
      screen.getByText(/The nearest verified organization is Sahyadri Health Trust in Pune, 87\.3 km away\./i)
    ).toBeInTheDocument();

    const expandBtn = screen.getByRole('button', { name: 'Search 100 km' });
    fireEvent.click(expandBtn);

    await waitFor(() => {
      expect(mocks.getNearbyOrganizations).toHaveBeenCalledWith(
        expect.objectContaining({ radiusKm: 100 })
      );
    });

    expect(await screen.findByText('Sahyadri Health Trust')).toBeInTheDocument();
    expect(screen.getByText('87.3 km')).toBeInTheDocument();
  });

  it('DonorNearby shows 500 km fallback copy when nearestOrganization is null', async () => {
    mocks.getNearbyOrganizations.mockResolvedValue({
      data: {
        total: 0,
        organizations: [],
        nearestOrganization: null,
      },
    });

    render(
      <MemoryRouter>
        <DonorNearby />
      </MemoryRouter>
    );

    expect(await screen.findByText(/No verified organizations found within 500 km yet\./i)).toBeInTheDocument();
  });

  it('NgoFindMedicines reads radii from config with default 10 km and offers Search 20 km / Expand to 500 km when empty', async () => {
    mocks.getAvailableMedicines.mockResolvedValue({
      data: { total: 0, donations: [] },
    });

    render(
      <MemoryRouter>
        <NgoFindMedicines />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.getAvailableMedicines).toHaveBeenCalledWith(
        expect.objectContaining({ radiusKm: 10 })
      );
    });

    expect(await screen.findByText(/No Medicines Available within 10 km/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Search 20 km' }));

    await waitFor(() => {
      expect(mocks.getAvailableMedicines).toHaveBeenCalledWith(
        expect.objectContaining({ radiusKm: 20 })
      );
    });
    expect(screen.getByRole('button', { name: 'Expand to 500 km' })).toBeInTheDocument();
  });
});
