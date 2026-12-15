import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import ImpactPage, { sanitizeCsvCell, buildImpactCsvContent } from '../pages/public/ImpactPage';
import Home from '../pages/public/Home';
import * as publicApi from '../api/public.api';

const mockUsePublicConfig = vi.hoisted(() => vi.fn());
const mockUseReducedMotion = vi.hoisted(() => vi.fn());

vi.mock('../hooks/usePublicConfig', () => ({
  __esModule: true,
  default: mockUsePublicConfig,
  usePublicConfig: mockUsePublicConfig,
  isFeatureEnabled: (cfg, key) =>
    !cfg?.features || !(key in cfg.features) ? true : Boolean(cfg.features[key]),
}));

vi.mock('framer-motion', async () => {
  const actual = await vi.importActual('framer-motion');
  return {
    ...actual,
    useReducedMotion: mockUseReducedMotion,
  };
});

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div data-testid="mock-recharts">{children}</div>,
  BarChart: ({ children }) => <svg data-testid="mock-bar-chart">{children}</svg>,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Legend: () => null,
}));

vi.mock('../api/public.api', () => ({
  __esModule: true,
  getPublicStats: vi.fn(),
  getPublicImpact: vi.fn(),
  getPublicOrganizations: vi.fn(),
  getPublicConfig: vi.fn(),
}));

describe('Part 8 Frontend: Public Impact Dashboard, Home Strip, CSV & Multi-language', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    mockUseReducedMotion.mockReturnValue(true);
    mockUsePublicConfig.mockReturnValue({
      config: { features: { impactPublic: true } },
    });
    publicApi.getPublicOrganizations.mockResolvedValue({
      success: true,
      data: { organizations: [] },
    });
  });

  it('renders honest zero-state and action CTAs when there is no activity yet', async () => {
    publicApi.getPublicImpact.mockResolvedValue({
      success: true,
      data: {
        isZeroState: true,
        completedHandovers: 0,
        medicinesTransferredUnits: 0,
        verifiedOrganizations: 0,
        citiesCovered: 0,
        itemsSafetyScreenedOut: 0,
        pharmacistVerifications: 0,
        averageDaysSubmitToHandover: null,
        unitsDispensedReportedByOrganizations: 0,
        disposalsSelfDeclared: 0,
        monthly: [],
        generatedAt: '2026-08-01T10:00:00.000Z',
      },
    });

    render(
      <MemoryRouter>
        <ImpactPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByText(/We are just getting started\. Be among the first to join/i)
      ).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: /Register account/i })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: /Learn how NGOs join/i })).toHaveAttribute('href', '/for-ngos');
    expect(screen.getByRole('link', { name: /Verify a medicine ID/i })).toHaveAttribute('href', '/verify');
  });

  it('renders real aggregates, donor-declared/self-reported labels, safety rigor section, methodology & copy share', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    publicApi.getPublicImpact.mockResolvedValue({
      success: true,
      data: {
        isZeroState: false,
        completedHandovers: 6,
        medicinesTransferredUnits: 240,
        verifiedOrganizations: 4,
        citiesCovered: 2,
        itemsSafetyScreenedOut: 7,
        safetyBreakdown: {
          autoScreening: 4,
          pharmacist: 2,
          receiptRejection: 1,
        },
        pharmacistVerifications: 18,
        averageDaysSubmitToHandover: null,
        unitsDispensedReportedByOrganizations: 85,
        disposalsSelfDeclared: 3,
        monthly: [
          {
            month: '2026-07',
            label: 'Jul 2026',
            completedHandovers: 6,
            medicinesTransferredUnits: 240,
            pharmacistVerifications: 18,
            itemsSafetyScreenedOut: 7,
            unitsDispensedReported: 85,
            disposalsSelfDeclared: 3,
          },
        ],
        thresholds: { minCityContributors: 3, minHandoversForAvgDays: 5 },
        generatedAt: '2026-08-01T10:00:00.000Z',
      },
    });

    render(
      <MemoryRouter>
        <ImpactPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('240')).toBeInTheDocument();
    });

    expect(screen.getByText(/7 items were stopped before reaching a patient/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Units as declared by donors/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Self-reported/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Not enough data yet \(needs 5\+ completed handovers\)/i)).toBeInTheDocument();
    expect(screen.getByText('How we count')).toBeInTheDocument();
    expect(screen.getByTestId('mock-recharts')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copy link to public impact dashboard/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
  });

  it('reuses /api/public/impact in Home Live Impact strip and links to /impact', async () => {
    publicApi.getPublicImpact.mockResolvedValue({
      success: true,
      data: {
        isZeroState: false,
        completedHandovers: 11,
        medicinesTransferredUnits: 320,
        verifiedOrganizations: 5,
        citiesCovered: 2,
      },
    });

    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(publicApi.getPublicImpact).toHaveBeenCalledWith(12);
      expect(screen.getByText('320')).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: /View public impact/i })).toHaveAttribute('href', '/impact');
  });

  it('translates ImpactPage cleanly in Hindi and Marathi', async () => {
    publicApi.getPublicImpact.mockResolvedValue({
      success: true,
      data: {
        isZeroState: true,
        monthly: [],
        generatedAt: '2026-08-01T10:00:00.000Z',
      },
    });

    render(
      <MemoryRouter>
        <ImpactPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Public impact dashboard/i })).toBeInTheDocument();
    });

    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /सार्वजनिक प्रभाव डैशबोर्ड/i })).toBeInTheDocument();
    });

    await act(async () => {
      await i18n.changeLanguage('mr');
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /सार्वजनिक प्रभाव डॅशबोर्ड/i })).toBeInTheDocument();
    });
  });

  it('sanitizes spreadsheet formulas in client CSV export', () => {
    expect(sanitizeCsvCell('=1+1')).toBe("'=1+1");
    expect(sanitizeCsvCell('+SUM(A1)')).toBe("'+SUM(A1)");
    expect(sanitizeCsvCell('-5')).toBe("'-5");
    expect(sanitizeCsvCell('@CMD')).toBe("'@CMD");

    const csv = buildImpactCsvContent({
      completedHandovers: 2,
      medicinesTransferredUnits: 30,
      verifiedOrganizations: 1,
      citiesCovered: 0,
      itemsSafetyScreenedOut: 4,
      pharmacistVerifications: 5,
      averageDaysSubmitToHandover: null,
      unitsDispensedReportedByOrganizations: 0,
      disposalsSelfDeclared: 0,
      generatedAt: '=BAD',
      monthly: [],
    });
    expect(csv).toContain("'=BAD");
    expect(csv).toContain('Units as declared by donors');
  });

  it('shows error banner and recovers when clicking Retry', async () => {
    publicApi.getPublicImpact
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        success: true,
        data: {
          isZeroState: true,
          monthly: [],
          generatedAt: '2026-08-01T10:00:00.000Z',
        },
      });

    render(
      <MemoryRouter>
        <ImpactPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Unable to load public impact data/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/We are just getting started\. Be among the first to join/i)
      ).toBeInTheDocument();
    });
  });
});
