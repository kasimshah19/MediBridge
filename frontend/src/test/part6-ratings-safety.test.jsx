import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import OrgRatingBadge from '../components/safety/OrgRatingBadge';
import ReportProblemButton from '../components/safety/ReportProblemButton';
import HandoverRatingCard from '../components/safety/HandoverRatingCard';
import NgoFeedbackPanel from '../components/safety/NgoFeedbackPanel';
import AdminSafetyPage from '../pages/admin/AdminSafetyPage';
import * as ratingApi from '../api/rating.api';
import * as abuseReportApi from '../api/abuseReport.api';

const mockUsePublicConfig = vi.hoisted(() => vi.fn());

vi.mock('../hooks/usePublicConfig', () => ({
  __esModule: true,
  usePublicConfig: mockUsePublicConfig,
  isFeatureEnabled: (cfg, key) =>
    !cfg?.features || !(key in cfg.features) ? true : Boolean(cfg.features[key]),
  useFeatureEnabled: (key) => {
    const cfg = mockUsePublicConfig()?.config;
    const enabled = !cfg?.features || !(key in cfg.features) ? true : Boolean(cfg.features[key]);
    return { enabled, loading: false };
  },
}));

vi.mock('../api/rating.api', () => ({
  __esModule: true,
  submitRating: vi.fn(),
  updateRating: vi.fn(),
  getPendingRatings: vi.fn(),
  getTransferRatingContext: vi.fn(),
  getMyOrganizationFeedback: vi.fn(),
  getAdminRatings: vi.fn(),
  hideAdminRating: vi.fn(),
}));

vi.mock('../api/abuseReport.api', () => ({
  __esModule: true,
  submitAbuseReport: vi.fn(),
  getMyAbuseReports: vi.fn(),
  getAdminSafetyReports: vi.fn(),
  getAdminSafetyReportDetail: vi.fn(),
  updateAdminSafetyReport: vi.fn(),
}));

describe('Part 6 Frontend: Ratings, Org Feedback, ReportProblemButton & AdminSafetyPage', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    mockUsePublicConfig.mockReturnValue({
      config: { features: { ratings: true, abuseReports: true }, ratingMinPublic: 3 },
      loading: false,
    });
  });

  it('OrgRatingBadge hides numeric average below min-3 threshold and displays it once met', () => {
    const { rerender } = render(
      <OrgRatingBadge ratingSummary={{ avg: null, count: 2, meetsMinimum: false }} />
    );
    expect(screen.getByText(/Not enough ratings yet/i)).toBeTruthy();

    rerender(
      <OrgRatingBadge ratingSummary={{ avg: 4.7, count: 4, meetsMinimum: true }} />
    );
    expect(screen.getByText('4.7')).toBeTruthy();
    expect(screen.getByText(/4 ratings/i)).toBeTruthy();
  });

  it('ReportProblemButton shows mandatory 112 notice and submits report >= 20 chars', async () => {
    abuseReportApi.submitAbuseReport.mockResolvedValue({
      data: { report: { reportCode: 'ABR-2026-000001' } },
    });

    render(
      <ReportProblemButton
        targetType="organization"
        targetId="org-123"
        defaultCategory="harassment"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Report a problem/i }));
    expect(await screen.findByText(/call 112/i)).toBeTruthy();

    const submitBtn = screen.getByRole('button', { name: /Submit safety report/i });
    expect(submitBtn.disabled).toBe(true);

    const textarea = screen.getByPlaceholderText(/Describe what happened/i);
    fireEvent.change(textarea, {
      target: { value: 'Staff asked for an unofficial cash fee during medicine pickup.' },
    });
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(abuseReportApi.submitAbuseReport).toHaveBeenCalledWith({
        targetType: 'organization',
        targetId: 'org-123',
        category: 'harassment',
        description: 'Staff asked for an unofficial cash fee during medicine pickup.',
      });
    });
  });

  it('HandoverRatingCard submits donor rating and shows confidential warning for NGO -> donor', async () => {
    ratingApi.getTransferRatingContext.mockResolvedValue({
      data: {
        canRate: true,
        isPrivateDonorAssessment: false,
        counterpartyName: 'Seva Health NGO',
        myRating: null,
      },
    });
    ratingApi.submitRating.mockResolvedValue({ data: { rating: { _id: 'r-1' } } });

    const { unmount } = render(
      <HandoverRatingCard
        transferId="trf-1"
        transferStatus="completed"
        hasReceivedItem
      />
    );

    expect(await screen.findByText(/Seva Health NGO/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /On time/i }));
    fireEvent.change(screen.getByPlaceholderText(/Share brief handover feedback/i), {
      target: { value: 'Smooth handover at reception.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit rating/i }));

    await waitFor(() => {
      expect(ratingApi.submitRating).toHaveBeenCalledWith({
        transferId: 'trf-1',
        stars: 5,
        tags: ['on_time'],
        comment: 'Smooth handover at reception.',
      });
    });
    unmount();

    ratingApi.getTransferRatingContext.mockResolvedValue({
      data: {
        canRate: true,
        isPrivateDonorAssessment: true,
        counterpartyName: 'Donor',
        myRating: null,
      },
    });
    render(
      <HandoverRatingCard
        transferId="trf-2"
        transferStatus="completed"
        hasReceivedItem
      />
    );
    expect(
      await screen.findByText(/visible only to MediBridge administrators/i)
    ).toBeTruthy();
  });

  it('NgoFeedbackPanel hides comments below threshold and renders anonymous comments above threshold', async () => {
    ratingApi.getMyOrganizationFeedback.mockResolvedValueOnce({
      data: {
        organizationName: 'Care NGO',
        ratingSummary: { avg: null, count: 2, meetsMinimum: false },
        minPublic: 3,
        tagCounts: {},
        comments: [],
      },
    });

    const { unmount } = render(
      <MemoryRouter>
        <NgoFeedbackPanel />
      </MemoryRouter>
    );
    expect(await screen.findByText(/2 of 3 ratings collected/i)).toBeTruthy();
    unmount();

    ratingApi.getMyOrganizationFeedback.mockResolvedValueOnce({
      data: {
        organizationName: 'Care NGO',
        ratingSummary: { avg: 4.8, count: 4, meetsMinimum: true },
        minPublic: 3,
        tagCounts: { on_time: 3, polite: 2 },
        comments: [
          {
            _id: 'rat-1',
            stars: 5,
            tags: ['on_time'],
            comment: 'Very polite clinic coordinator.',
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <NgoFeedbackPanel />
      </MemoryRouter>
    );
    expect(await screen.findByText('4.8')).toBeTruthy();
    expect(screen.getByText(/Very polite clinic coordinator\./i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Report a problem/i })).toBeTruthy();
  });

  it('AdminSafetyPage manages reports, drawer review updates, rating moderation, and Hindi/Marathi translations', async () => {
    abuseReportApi.getAdminSafetyReports.mockResolvedValue({
      data: {
        summary: { open: 1, inReview: 0, resolvedOrDismissed: 0, urgentOpen: 1 },
        reports: [
          {
            _id: 'rep-1',
            reportCode: 'ABR-2026-000001',
            targetType: 'transfer',
            targetSummary: 'Transfer TRF-2026-000001',
            category: 'unsafe_or_fake_medicine',
            isUrgent: true,
            status: 'open',
            reporter: { _id: 'u-1', name: 'Asha Donor', role: 'donor' },
            notesCount: 0,
            createdAt: new Date().toISOString(),
          },
        ],
        pagination: { total: 1, page: 1, totalPages: 1 },
      },
    });

    abuseReportApi.getAdminSafetyReportDetail.mockResolvedValue({
      data: {
        report: {
          _id: 'rep-1',
          reportCode: 'ABR-2026-000001',
          targetType: 'transfer',
          targetSummary: 'Transfer TRF-2026-000001',
          category: 'unsafe_or_fake_medicine',
          status: 'open',
          description: 'Tampered blister seal spotted during pickup inspection.',
          reporterId: { name: 'Asha Donor', role: 'donor' },
          targetOwnerUserId: { name: 'Clinic Rep', role: 'ngo' },
          internalNotes: [],
          history: [{ status: 'open', note: 'Safety report submitted', at: new Date().toISOString() }],
          createdAt: new Date().toISOString(),
        },
        actionLinks: {
          usersUrl: '/admin/users?search=Clinic%20Rep',
          matchingUrl: '/admin/matching',
        },
      },
    });

    abuseReportApi.updateAdminSafetyReport.mockResolvedValue({
      data: {
        report: {
          _id: 'rep-1',
          reportCode: 'ABR-2026-000001',
          status: 'resolved',
          description: 'Tampered blister seal spotted during pickup inspection.',
          internalNotes: [{ note: 'Verified manually', createdAt: new Date().toISOString() }],
          history: [],
          createdAt: new Date().toISOString(),
        },
        actionLinks: {},
      },
    });

    ratingApi.getAdminRatings.mockResolvedValue({
      data: {
        stats: { totalAll: 1, hiddenCount: 0, donorToOrgCount: 0, ngoToDonorCount: 1 },
        ratings: [
          {
            _id: 'rat-ngo-1',
            transferCode: 'TRF-2026-000001',
            direction: 'ngo_to_donor',
            stars: 2,
            tags: ['late'],
            comment: 'Arrived 40 mins late',
            rater: { name: 'Seva Clinic', role: 'ngo' },
            targetUser: { name: 'Asha Donor', role: 'donor' },
            isHidden: false,
            createdAt: new Date().toISOString(),
          },
        ],
        pagination: { total: 1, page: 1, totalPages: 1 },
      },
    });
    ratingApi.hideAdminRating.mockResolvedValue({ data: { rating: { isHidden: true } } });

    const { unmount } = render(
      <MemoryRouter>
        <AdminSafetyPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('ABR-2026-000001')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Inspect/i }));
    expect(await screen.findByText(/Human-only review/i)).toBeTruthy();
    expect(screen.getByText(/Tampered blister seal spotted/i)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/Document findings/i), {
      target: { value: 'Verified manually with pharmacist.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save review update/i }));

    await waitFor(() => {
      expect(abuseReportApi.updateAdminSafetyReport).toHaveBeenCalledWith('rep-1', {
        note: 'Verified manually with pharmacist.',
      });
    });

    // Switch to Ratings Moderation tab & hide NGO->donor rating
    fireEvent.click(screen.getByRole('button', { name: /Ratings moderation/i }));
    expect(await screen.findByText(/Arrived 40 mins late/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Report a problem/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Hide rating/i }));
    fireEvent.change(screen.getByPlaceholderText(/Explain why this rating/i), {
      target: { value: 'Contains inaccurate scheduling blame.' },
    });
    const confirmButtons = screen.getAllByRole('button', { name: /Hide rating/i });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);
    await waitFor(() => {
      expect(ratingApi.hideAdminRating).toHaveBeenCalledWith('rat-ngo-1', {
        hidden: true,
        reason: 'Contains inaccurate scheduling blame.',
      });
    });
    unmount();

    await i18n.changeLanguage('hi');
    const hiView = render(
      <MemoryRouter>
        <AdminSafetyPage />
      </MemoryRouter>
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: /सुरक्षा रिपोर्ट और रेटिंग मॉडरेशन/i })
    ).toBeTruthy();
    hiView.unmount();

    await i18n.changeLanguage('mr');
    render(
      <MemoryRouter>
        <AdminSafetyPage />
      </MemoryRouter>
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: /सुरक्षा अहवाल आणि रेटिंग मॉडरेशन/i })
    ).toBeTruthy();
  });
});
