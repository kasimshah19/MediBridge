import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import PickupScheduleCard from '../components/handover/PickupScheduleCard';
import UpcomingPickupsCard from '../components/handover/UpcomingPickupsCard';
import * as pickupApi from '../api/pickup.api';

const mockUsePublicConfig = vi.hoisted(() => vi.fn());

vi.mock('../hooks/usePublicConfig', () => ({
  __esModule: true,
  usePublicConfig: mockUsePublicConfig,
  isFeatureEnabled: (cfg, key) =>
    !cfg?.features || !(key in cfg.features) ? true : Boolean(cfg.features[key]),
}));

vi.mock('../api/pickup.api', () => ({
  __esModule: true,
  getPickupByTransfer: vi.fn(),
  proposePickupSlots: vi.fn(),
  confirmPickupSlot: vi.fn(),
  declinePickupProposals: vi.fn(),
  reschedulePickup: vi.fn(),
  reportPickupNoShow: vi.fn(),
  downloadPickupIcs: vi.fn(),
  getMyPickups: vi.fn(),
}));

describe('Part 4 Frontend: PickupScheduleCard & UpcomingPickupsCard', () => {
  const basePickup = {
    _id: 'pkp-1',
    pickupCode: 'PKP-2026-000001',
    transferId: 'trf-1',
    transferCode: 'TRF-2026-000001',
    transferStatus: 'scheduled',
    status: 'proposed',
    preferredTimeSlot: 'Evening 17:00 - 19:00',
    proposalRounds: 0,
    rescheduleCount: 0,
    activeRoundBy: null,
    proposals: [],
    history: [{ _id: 'h-1', status: 'proposed', note: 'Pickup initialized', at: '2026-06-10T09:00:00Z' }],
    limits: {
      maxProposalRounds: 3,
      maxRescheduleCount: 2,
      remainingProposalRounds: 3,
      remainingReschedules: 2,
    },
    canPromptFeedback: false,
    canReportNoShow: false,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    mockUsePublicConfig.mockReturnValue({
      config: { features: { pickups: true } },
      loading: false,
    });
    pickupApi.getPickupByTransfer.mockResolvedValue({ data: { pickup: structuredClone(basePickup) } });
    pickupApi.proposePickupSlots.mockResolvedValue({
      data: {
        pickup: {
          ...structuredClone(basePickup),
          proposalRounds: 1,
          activeRoundBy: 'donor',
          proposals: [
            {
              _id: 'slot-1',
              proposedBy: 'donor',
              startAt: '2026-06-15T04:30:00Z',
              endAt: '2026-06-15T05:30:00Z',
            },
          ],
        },
      },
    });
    pickupApi.confirmPickupSlot.mockResolvedValue({
      data: {
        pickup: {
          ...structuredClone(basePickup),
          status: 'confirmed',
          confirmedSlot: {
            startAt: '2026-06-15T04:30:00Z',
            endAt: '2026-06-15T05:30:00Z',
          },
        },
      },
    });
    pickupApi.reportPickupNoShow.mockResolvedValue({
      data: {
        pickup: {
          ...structuredClone(basePickup),
          status: 'no_show_org',
          noShow: { reasonCode: 'NOT_AT_LOCATION', note: 'Waited 30 minutes at gate' },
        },
      },
    });
    pickupApi.getMyPickups.mockResolvedValue({
      data: {
        items: [
          {
            _id: 'pkp-1',
            pickupCode: 'PKP-2026-000001',
            transferId: 'trf-1',
            transferCode: 'TRF-2026-000001',
            organizationName: 'Care Foundation',
            confirmedSlot: {
              startAt: '2026-06-15T04:30:00Z',
              endAt: '2026-06-15T05:30:00Z',
            },
          },
        ],
      },
    });
  });

  it('hides PickupScheduleCard & UpcomingPickupsCard cleanly when feature flag is off', async () => {
    mockUsePublicConfig.mockReturnValue({
      config: { features: { pickups: false } },
      loading: false,
    });

    render(
      <MemoryRouter>
        <PickupScheduleCard transferId="trf-1" transferCode="TRF-2026-000001" role="donor" />
        <UpcomingPickupsCard role="donor" />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('pickup-schedule-card')).toBeNull();
    expect(screen.queryByTestId('upcoming-pickups-card')).toBeNull();
  });

  it('renders preferred time hint, builds and sends slot proposals, and renders across en/hi/mr', async () => {
    render(
      <MemoryRouter>
        <PickupScheduleCard transferId="trf-1" transferCode="TRF-2026-000001" role="donor" />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('pickup-schedule-card')).toBeTruthy();
    expect(screen.getByText(/Evening 17:00 - 19:00/)).toBeTruthy();

    fireEvent.click(screen.getByTestId('pickup-duration-90'));
    fireEvent.click(screen.getByTestId('add-pickup-slot-btn'));
    fireEvent.click(screen.getByTestId('submit-pickup-proposals-btn'));

    await waitFor(() => expect(pickupApi.proposePickupSlots).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('pickup-waiting-box')).toBeTruthy();

    await i18n.changeLanguage('hi');
    await waitFor(() =>
      expect(screen.getByText(i18n.getResource('hi', 'common', 'pickup.title'))).toBeTruthy()
    );
    await i18n.changeLanguage('mr');
    await waitFor(() =>
      expect(screen.getByText(i18n.getResource('mr', 'common', 'pickup.title'))).toBeTruthy()
    );
  });

  it('allows counterparty to confirm slot, download ICS, open post-slot prompt, and submit no-show', async () => {
    pickupApi.getPickupByTransfer.mockResolvedValueOnce({
      data: {
        pickup: {
          ...structuredClone(basePickup),
          activeRoundBy: 'donor',
          proposalRounds: 1,
          proposals: [
            {
              _id: 'slot-1',
              proposedBy: 'donor',
              startAt: '2026-06-15T04:30:00Z',
              endAt: '2026-06-15T05:30:00Z',
            },
          ],
        },
      },
    });

    const { rerender } = render(
      <MemoryRouter>
        <PickupScheduleCard transferId="trf-1" transferCode="TRF-2026-000001" role="ngo" />
      </MemoryRouter>
    );

    const confirmBtn = await screen.findByTestId('confirm-slot-btn-slot-1');
    fireEvent.click(confirmBtn);
    await waitFor(() => expect(pickupApi.confirmPickupSlot).toHaveBeenCalledWith('trf-1', 'slot-1'));

    const icsBtn = await screen.findByTestId('pickup-ics-btn');
    fireEvent.click(icsBtn);
    await waitFor(() => expect(pickupApi.downloadPickupIcs).toHaveBeenCalledWith('trf-1', 'TRF-2026-000001'));

    // Re-render with post-meeting prompt active
    pickupApi.getPickupByTransfer.mockResolvedValueOnce({
      data: {
        pickup: {
          ...structuredClone(basePickup),
          status: 'confirmed',
          confirmedSlot: {
            startAt: '2026-06-15T04:30:00Z',
            endAt: '2026-06-15T05:30:00Z',
          },
          canPromptFeedback: true,
          canReportNoShow: true,
        },
      },
    });
    rerender(
      <MemoryRouter>
        <PickupScheduleCard transferId="trf-2" transferCode="TRF-2026-000002" role="donor" />
      </MemoryRouter>
    );

    const reportBtn = await screen.findByTestId('report-noshow-btn');
    fireEvent.click(reportBtn);
    fireEvent.change(screen.getByTestId('noshow-note-input'), {
      target: { value: 'NGO coordinator unreachable for 45 mins' },
    });
    fireEvent.click(screen.getByTestId('submit-noshow-btn'));

    await waitFor(() => expect(pickupApi.reportPickupNoShow).toHaveBeenCalledWith('trf-2', {
      reasonCode: 'NOT_AT_LOCATION',
      note: 'NGO coordinator unreachable for 45 mins',
    }));
    expect(await screen.findByTestId('pickup-noshow-banner')).toBeTruthy();
  });

  it('renders UpcomingPickupsCard with real confirmed pickups', async () => {
    render(
      <MemoryRouter>
        <UpcomingPickupsCard role="donor" />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('upcoming-pickups-card')).toBeTruthy();
    expect(await screen.findByText('Care Foundation')).toBeTruthy();
  });
});
