import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import OrgResponsivenessBadge, {
  WhyThisOrderBanner,
} from '../components/matching/OrgResponsivenessBadge';
import NgoDashboard from '../pages/ngo/NgoDashboard';
import AdminAnalyticsPage from '../pages/admin/AdminAnalyticsPage';
import * as ngoApi from '../api/ngo.api';
import * as forecastApi from '../api/forecast.api';
import * as inventoryApi from '../api/inventory.api';
import analyticsApi from '../api/analytics.api';
import * as authContext from '../context/AuthContext';

const mockUsePublicConfig = vi.hoisted(() => vi.fn());

vi.mock('../hooks/usePublicConfig', () => ({
  default: mockUsePublicConfig,
  usePublicConfig: mockUsePublicConfig,
  isFeatureEnabled: (cfg, key) =>
    !cfg?.features || !(key in cfg.features) ? true : Boolean(cfg.features[key]),
  useFeatureEnabled: vi.fn(() => ({ enabled: true, loading: false })),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../api/ngo.api', () => ({
  getNgoSummary: vi.fn(),
}));

vi.mock('../api/forecast.api', () => ({
  getNgoForecastSummary: vi.fn(),
}));

vi.mock('../api/inventory.api', () => ({
  getInventorySummary: vi.fn(),
}));

vi.mock('../api/analytics.api', () => ({
  default: {
    getOverview: vi.fn(),
    getTimeSeries: vi.fn(),
    getFunnel: vi.fn(),
    getRejections: vi.fn(),
    getExpiry: vi.fn(),
    getTopMedicines: vi.fn(),
    getOrganizations: vi.fn(),
    getPharmacists: vi.fn(),
    getGeo: vi.fn(),
    getSystem: vi.fn(),
  },
}));

vi.mock('../components/handover/UpcomingPickupsCard', () => ({
  default: () => <div data-testid="mock-upcoming-pickups" />,
}));

vi.mock('../components/safety/PendingRatingsBanner', () => ({
  default: () => null,
}));

vi.mock('../components/maps/DensitySwitch', () => ({
  default: () => <div data-testid="mock-density-map" />,
}));

describe('AI Assist Pack Part 5: UI Surfaces for Match Ranking & Response Stats', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    const enabledCfg = {
      config: { features: { matchRanking: true, inventory: false, ratings: false } },
      loading: false,
    };
    mockUsePublicConfig.mockReturnValue(enabledCfg);
    authContext.useAuth.mockReturnValue({
      user: {
        _id: 'u-ngo',
        name: 'Care Rep',
        role: 'ngo',
        organizationId: { _id: 'org1', name: 'Hope Care NGO' },
      },
    });
  });

  it('renders donor-safe OrgResponsivenessBadge and expandable WhyThisOrderBanner across en/hi/mr and hides when flag off', async () => {
    const { rerender } = render(
      <div>
        <WhyThisOrderBanner
          rankingExplanation={{
            weights: { name: 45, urgency: 15, distance: 15, shelfLife: 15, responsiveness: 10 },
            minSample: 5,
          }}
        />
        <OrgResponsivenessBadge chipKey="responds_1d" />
        <OrgResponsivenessBadge chipKey="not_enough_history" />
      </div>
    );

    expect(screen.getByText('Usually responds within a day')).toBeInTheDocument();
    expect(screen.getByText('Not enough history yet')).toBeInTheDocument();
    expect(screen.queryByText(/unreliable/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Details/i }));
    expect(screen.getByText(/organization responsiveness \(10%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Ties break deterministically/i)).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    expect(screen.getByText('सामान्यतः एक दिन में उत्तर देते हैं')).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('mr');
    });
    expect(screen.getByText('साधारणतः एका दिवसात प्रतिसाद देतात')).toBeInTheDocument();

    mockUsePublicConfig.mockReturnValue({
      config: { features: { matchRanking: false } },
      loading: false,
    });
    rerender(
      <div>
        <WhyThisOrderBanner
          rankingExplanation={{
            weights: { name: 45, urgency: 15, distance: 15, shelfLife: 15, responsiveness: 10 },
          }}
        />
        <OrgResponsivenessBadge chipKey="responds_1d" />
      </div>
    );
    expect(screen.queryByTestId('why-this-order-banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('org-responsiveness-responds_1d')).not.toBeInTheDocument();
  });

  it('renders "Your response stats" card on NgoDashboard and hides cleanly when disabled', async () => {
    ngoApi.getNgoSummary.mockResolvedValue({
      data: {
        openRequirements: 2,
        fulfilledRequirements: 1,
        pendingClaims: 1,
        acceptedMatches: 3,
        availableNearbyCount: 4,
        recentClaims: [],
        responseStats: {
          window: '180d',
          claimsReceived: 3,
          claimsAccepted: 2,
          claimsDeclined: 0,
          claimsExpiredNoResponse: 0,
          decidedCount: 2,
          acceptanceRate: 100,
          medianResponseHours: 6,
          handoverCompletionRate: 100,
          responsivenessPoints: 5,
          maxResponsivenessPoints: 10,
          isNeutralSample: true,
          minSampleRequired: 5,
        },
      },
    });
    forecastApi.getNgoForecastSummary.mockResolvedValue({ data: null });
    inventoryApi.getInventorySummary.mockResolvedValue({ data: null });

    const { rerender } = render(
      <MemoryRouter>
        <NgoDashboard />
      </MemoryRouter>
    );

    const card = await screen.findByTestId('ngo-response-stats-card');
    expect(card).toBeInTheDocument();
    expect(screen.getByText('Your response stats')).toBeInTheDocument();
    expect(screen.getByText('Neutral score (2 of 5 decided)')).toBeInTheDocument();
    expect(screen.getByText('6h')).toBeInTheDocument();

    mockUsePublicConfig.mockReturnValue({
      config: { features: { matchRanking: false, inventory: false, ratings: false } },
      loading: false,
    });
    rerender(
      <MemoryRouter>
        <NgoDashboard />
      </MemoryRouter>
    );
    expect(screen.queryByTestId('ngo-response-stats-card')).not.toBeInTheDocument();
  });

  it('renders 180d matching behavior columns in AdminAnalyticsPage organizations table', async () => {
    analyticsApi.getOverview.mockResolvedValue({ data: { trends: {}, totalDonations: 0 } });
    analyticsApi.getTimeSeries.mockResolvedValue({ data: { series: [] } });
    analyticsApi.getFunnel.mockResolvedValue({ data: { steps: [] } });
    analyticsApi.getRejections.mockResolvedValue({
      data: { autoScreening: [], pharmacist: [], receipt: [] },
    });
    analyticsApi.getExpiry.mockResolvedValue({ data: { distribution: {}, timeline: [] } });
    analyticsApi.getTopMedicines.mockResolvedValue({ data: { mostDonated: [], mostRequested: [] } });
    analyticsApi.getOrganizations.mockResolvedValue({
      data: {
        organizations: [
          {
            organizationId: 'org-fast',
            name: 'Fast Care NGO',
            city: 'Mumbai',
            claimsReceived: 6,
            acceptanceRate: 100,
            avgResponseHours: 4,
            itemsReceived: 20,
            behaviorStats: {
              responsivenessPoints: 10,
              maxResponsivenessPoints: 10,
              medianResponseHours: 4,
              handoverCompletionRate: 95,
              isNeutralSample: false,
            },
          },
        ],
      },
    });
    analyticsApi.getPharmacists.mockResolvedValue({ data: { pharmacists: [] } });
    analyticsApi.getGeo.mockResolvedValue({ data: { donationCities: [], mapPoints: [] } });
    analyticsApi.getSystem.mockResolvedValue({ data: {} });

    render(
      <MemoryRouter>
        <AdminAnalyticsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Fast Care NGO')).toBeInTheDocument();
    expect(screen.getByText('Match Behavior')).toBeInTheDocument();
    expect(screen.getByText('Completion (180d)')).toBeInTheDocument();
    expect(screen.getByText(/10\/10/)).toBeInTheDocument();
    expect(screen.getByText('95%')).toBeInTheDocument();
  });
});
