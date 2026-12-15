import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import DisposalPage from '../pages/public/DisposalPage';
import SafeDisposalCard from '../components/disposal/SafeDisposalCard';
import AdminDisposalPage from '../pages/admin/AdminDisposalPage';
import * as disposalApi from '../api/disposal.api';

const mockUsePublicConfig = vi.hoisted(() => vi.fn());
const mockUseAuth = vi.hoisted(() => vi.fn());

vi.mock('../hooks/usePublicConfig', () => ({
  __esModule: true,
  default: mockUsePublicConfig,
  usePublicConfig: mockUsePublicConfig,
  isFeatureEnabled: (cfg, key) =>
    !cfg?.features || !(key in cfg.features) ? true : Boolean(cfg.features[key]),
}));

vi.mock('../context/AuthContext', () => ({
  __esModule: true,
  useAuth: mockUseAuth,
}));

vi.mock('../components/maps/MapViewSwitch', () => ({
  __esModule: true,
  default: ({ markers = [] }) => (
    <div data-testid="mock-disposal-map">Markers: {markers.length}</div>
  ),
}));

vi.mock('../components/maps/LocationPickerSwitch', () => ({
  __esModule: true,
  default: ({ onChange }) => (
    <button
      type="button"
      onClick={() => onChange?.({ lat: 18.5204, lng: 73.8567 })}
    >
      Pick Demo Coordinates
    </button>
  ),
}));

vi.mock('../api/disposal.api', () => ({
  __esModule: true,
  getPublicDisposalPoints: vi.fn(),
  getEligibleDisposalItems: vi.fn(),
  getMyDisposalRecords: vi.fn(),
  createDisposalRecord: vi.fn(),
  getAdminDisposalPoints: vi.fn(),
  createAdminDisposalPoint: vi.fn(),
  updateAdminDisposalPoint: vi.fn(),
  deleteAdminDisposalPoint: vi.fn(),
  getAdminDisposalSummary: vi.fn(),
}));

describe('Part 7 Frontend: Disposal Directory, Self-Declared Card & Admin Curated Points', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    mockUsePublicConfig.mockReturnValue({
      config: {
        geoRadiiKm: [5, 10, 20, 50, 100, 150, 200, 300, 400, 500],
        defaultRadiusKm: 10,
        features: { disposal: true, abuseReports: true },
      },
      loading: false,
    });
    mockUseAuth.mockReturnValue({ user: { _id: 'donor-1', role: 'donor' } });
  });

  it('DisposalPage shows cautious guidance disclaimer, honest empty state, and public point cards with Report incorrect info', async () => {
    disposalApi.getPublicDisposalPoints.mockResolvedValueOnce({
      data: { points: [] },
    });

    const { unmount } = render(
      <MemoryRouter>
        <DisposalPage />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/General guidance only\. Follow your local authorities' rules\./i)
    ).toBeTruthy();
    expect(
      await screen.findByText(/No disposal points are listed yet in this area/i)
    ).toBeTruthy();
    unmount();

    disposalApi.getPublicDisposalPoints.mockResolvedValueOnce({
      data: {
        points: [
          {
            _id: 'dp-1',
            name: 'Shivajinagar Municipal Drop Box',
            type: 'municipal',
            address: 'PMC Ward Desk',
            city: 'Pune',
            state: 'Maharashtra',
            pincode: '411005',
            location: { lat: 18.53, lng: 73.84 },
            openingHours: '09:00 - 17:00',
            notes: 'Tablets and syrups accepted',
            contact: '02025501000',
            lastVerifiedAt: new Date().toISOString(),
            distanceKm: 1.4,
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <DisposalPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Shivajinagar Municipal Drop Box/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Report incorrect info/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open in maps/i })).toBeTruthy();
  });

  it('SafeDisposalCard enforces self-declared confirmation checkbox and submits eligible rejected item', async () => {
    disposalApi.getPublicDisposalPoints.mockResolvedValue({ data: { points: [] } });
    disposalApi.createDisposalRecord.mockResolvedValue({
      data: { record: { _id: 'rec-1', recordCode: 'DSP-2026-000001' } },
    });

    const onDisposed = vi.fn();
    render(
      <MemoryRouter>
        <SafeDisposalCard
          donation={{
            _id: 'don-1',
            location: { coordinates: [73.8567, 18.5204] },
            items: [
              {
                _id: 'med-1',
                medicineId: 'MED-2026-000111',
                name: 'Expired Syrup',
                status: 'rejected',
              },
              {
                _id: 'med-2',
                medicineId: 'MED-2026-000112',
                name: 'Approved Strip',
                status: 'approved',
              },
            ],
          }}
          onDisposed={onDisposed}
        />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Dispose safely/i)).toBeTruthy();
    expect(screen.getByText(/Expired Syrup/i)).toBeTruthy();
    expect(screen.queryByText(/Approved Strip/i)).toBeNull();

    const submitBtn = screen.getByRole('button', { name: /Confirm self-declared disposal/i });
    expect(submitBtn.disabled).toBe(true);

    // Tick the self-declared confirmation checkbox
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[checkboxes.length - 1]);
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(disposalApi.createDisposalRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          medicineIds: ['med-1'],
          confirmed: true,
        })
      );
      expect(onDisposed).toHaveBeenCalled();
    });
  });

  it('AdminDisposalPage renders stale reverification alert, records tab, and Hindi/Marathi headings', async () => {
    disposalApi.getAdminDisposalPoints.mockResolvedValue({
      data: {
        stats: { totalAll: 1, activeCount: 1, staleCount: 1, staleDays: 180 },
        points: [
          {
            _id: 'dp-stale',
            name: 'Old Chemist Dropoff',
            type: 'pharmacy',
            address: '12 Tilak Rd',
            city: 'Pune',
            state: 'Maharashtra',
            pincode: '411030',
            location: { lat: 18.51, lng: 73.85 },
            status: 'active',
            verificationNotes: 'Called manager',
            lastVerifiedAt: new Date(Date.now() - 200 * 86400 * 1000).toISOString(),
            daysSinceVerified: 200,
            needsReverification: true,
          },
        ],
      },
    });

    disposalApi.getAdminDisposalSummary.mockResolvedValue({
      data: {
        counts: {
          totalPoints: 1,
          activePoints: 1,
          stalePointsCount: 1,
          totalRecords: 1,
          donorRecordsCount: 1,
          orgRecordsCount: 0,
          pendingEligibleCount: 0,
        },
        records: [
          {
            _id: 'rec-admin-1',
            recordCode: 'DSP-2026-000010',
            actorType: 'donor',
            actorSummary: { label: 'Riya', city: 'Pune' },
            method: 'pharmacy',
            itemCount: 1,
            declaredAt: new Date().toISOString(),
            selfDeclared: true,
          },
        ],
      },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/disposal-points']}>
        <AdminDisposalPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Verify check needed \(200d old\)/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Self-declared records/i }));
    expect(await screen.findByText('DSP-2026-000010')).toBeTruthy();
    expect(screen.getByText(/Riya \(Pune\)/i)).toBeTruthy();
    unmount();

    await i18n.changeLanguage('hi');
    const hiView = render(
      <MemoryRouter initialEntries={['/admin/disposal-points']}>
        <AdminDisposalPage />
      </MemoryRouter>
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: /निपटान केंद्र और स्व-घोषित लॉग/i })
    ).toBeTruthy();
    hiView.unmount();

    await i18n.changeLanguage('mr');
    render(
      <MemoryRouter initialEntries={['/admin/disposal-points']}>
        <AdminDisposalPage />
      </MemoryRouter>
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: /विल्हेवाट केंद्रे आणि स्वयं-घोषित नोंदी/i })
    ).toBeTruthy();
  });
});
