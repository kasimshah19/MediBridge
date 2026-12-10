import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RiskBadge from '../components/risk/RiskBadge';
import RiskSignalList from '../components/risk/RiskSignalList';
import RiskReviewPanel from '../components/risk/RiskReviewPanel';
import VerificationQueue from '../pages/pharmacist/VerificationQueue';
import VerificationDetail from '../pages/pharmacist/VerificationDetail';
import AdminRiskPage from '../pages/admin/AdminRiskPage';
import * as verificationApi from '../api/verification.api';
import * as riskApi from '../api/risk.api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'pharm-1', role: 'pharmacist', name: 'Test Pharmacist' },
  }),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div data-testid="chart-container">{children}</div>,
  BarChart: ({ children }) => <div>{children}</div>,
  Bar: () => <div />,
  XAxis: () => <div />,
  YAxis: () => <div />,
  Tooltip: () => <div />,
  CartesianGrid: () => <div />,
}));

vi.mock('../api/verification.api', () => ({
  getVerificationQueue: vi.fn(),
  getVerificationDonationDetail: vi.fn(),
  claimDonation: vi.fn(),
  releaseDonation: vi.fn(),
  getVerificationSummary: vi.fn(),
  submitMedicineDecision: vi.fn(),
}));

vi.mock('../api/risk.api', () => ({
  getAdminRiskSummary: vi.fn(),
  getAdminRiskDonations: vi.fn(),
  getAdminRiskDonationDetail: vi.fn(),
  reviewAdminRiskDonation: vi.fn(),
  recomputeAdminRiskDonation: vi.fn(),
  getDonorRiskHistory: vi.fn(),
}));

describe('Smart Fraud Detection UI Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('RiskBadge renders accessible icon + text labels and hides low risk unless showLow=true', () => {
    const { container, rerender } = render(<RiskBadge level="low" />);
    expect(container.firstChild).toBeNull();

    rerender(<RiskBadge level="medium" />);
    expect(screen.getByText('Extra attention needed')).toBeInTheDocument();

    rerender(<RiskBadge level="high" score={75} />);
    expect(screen.getByText('Extra attention needed — High risk')).toBeInTheDocument();
    expect(screen.getByText('(75/100)')).toBeInTheDocument();
  });

  it('RiskSignalList shows neutral hint messages and honest disclaimer, hiding points for pharmacist', () => {
    render(
      <RiskSignalList
        level="high"
        score={70}
        showScoreDetails={false}
        signals={[
          {
            code: 'DUPLICATE_PHOTO_CROSS_ACCOUNT',
            points: 35,
            message: 'One or more medicine photos visually match photos previously uploaded on the platform.',
          },
        ]}
      />
    );

    expect(screen.getByText('Why this was flagged')).toBeInTheDocument();
    expect(screen.getByText(/automated hint, not a finding/i)).toBeInTheDocument();
    expect(screen.queryByText(/\+35 pts/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/70\/100/)).not.toBeInTheDocument();
  });

  it('VerificationQueue renders "Needs extra attention" filter chip, Risk first sort, and RiskBadge on flagged cards', async () => {
    verificationApi.getVerificationQueue.mockResolvedValue({
      data: {
        queue: [
          {
            donationId: 'don-1',
            donationCode: 'DON-FLAG-1',
            status: 'under_verification',
            waitingHours: 2,
            donor: { firstName: 'Ravi', city: 'Pune' },
            itemCount: 2,
            pendingItemCount: 2,
            risk: { level: 'high', flagged: true },
          },
        ],
        pagination: { totalPages: 1, total: 1 },
        counts: { awaiting: 1, mine: 0, needs_info: 0, all: 1, flagged: 1 },
      },
    });

    render(
      <MemoryRouter>
        <VerificationQueue />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('DON-FLAG-1')).toBeInTheDocument());
    expect(screen.getByText('Extra attention needed')).toBeInTheDocument();

    const filterChip = screen.getByRole('button', { name: /Needs extra attention/i });
    fireEvent.click(filterChip);

    await waitFor(() =>
      expect(verificationApi.getVerificationQueue).toHaveBeenLastCalledWith(
        expect.objectContaining({ risk: 'flagged' })
      )
    );

    const sortSelect = screen.getByLabelText('Sort verification queue');
    fireEvent.change(sortSelect, { target: { value: 'risk_first' } });
    await waitFor(() =>
      expect(verificationApi.getVerificationQueue).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'risk_first' })
      )
    );
  });

  it('VerificationDetail renders calm "Why this was flagged" panel without scores or donor IDs', async () => {
    verificationApi.getVerificationDonationDetail.mockResolvedValue({
      data: {
        _id: 'don-2',
        donationCode: 'DON-FLAG-2',
        status: 'under_verification',
        waitingHours: 1,
        donor: { firstName: 'Asha', city: 'Nashik' },
        claim: null,
        isClaimedByMe: false,
        isReadOnly: true,
        risk: {
          level: 'medium',
          signals: [
            {
              code: 'UNUSUAL_QUANTITY',
              message: 'Higher unit quantity than typical household donations (90 max per item, 90 total).',
            },
          ],
        },
        items: [],
      },
    });

    render(
      <MemoryRouter initialEntries={['/pharmacist/verification/don-2']}>
        <Routes>
          <Route path="/pharmacist/verification/:donationId" element={<VerificationDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('DON-FLAG-2')).toBeInTheDocument());
    expect(screen.getByText('Why this was flagged')).toBeInTheDocument();
    expect(screen.getByText(/automated hint, not a finding/i)).toBeInTheDocument();
    expect(screen.getByText(/Higher unit quantity/i)).toBeInTheDocument();
  });

  it('RiskReviewPanel enforces min-10-char note and opens ConfirmDialog before submitting review', async () => {
    const onSubmitReview = vi.fn().mockResolvedValue(true);
    const onRecompute = vi.fn();

    render(
      <MemoryRouter>
        <RiskReviewPanel
          donation={{
            donationCode: 'DON-ADM-1',
            donor: { email: 'donor@example.com' },
            riskReviewHistory: [],
          }}
          onSubmitReview={onSubmitReview}
          onRecompute={onRecompute}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Save review decision/i }));
    expect(
      screen.getByText(/Please enter a review note of at least 10 characters/i)
    ).toBeInTheDocument();
    expect(onSubmitReview).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Review note/i), {
      target: { value: 'Checked photos and invoice; legitimate community stock.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save review decision/i }));

    await waitFor(() => expect(screen.getByText('Confirm risk review decision')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Confirm decision' }));

    await waitFor(() =>
      expect(onSubmitReview).toHaveBeenCalledWith({
        decision: 'cleared',
        note: 'Checked photos and invoice; legitimate community stock.',
      })
    );
  });

  it('AdminRiskPage displays flagged donations, summary stats, and detail score breakdown', async () => {
    riskApi.getAdminRiskSummary.mockResolvedValue({
      data: {
        flaggedLast30d: 4,
        highRiskCount: 1,
        awaitingReviewCount: 2,
        clearedCount: 2,
        topSignals: [{ code: 'HIGH_SUBMISSION_VELOCITY', count: 3 }],
      },
    });
    riskApi.getAdminRiskDonations.mockResolvedValue({
      data: {
        items: [
          {
            _id: 'don-99',
            donationCode: 'DON-HIGH-99',
            status: 'under_verification',
            submittedAt: '2026-12-01T10:00:00.000Z',
            donor: { firstName: 'Test', ref: 'DNR-U99999', accountStatus: 'active' },
            riskAssessment: {
              score: 70,
              level: 'high',
              signals: [{ code: 'HIGH_SUBMISSION_VELOCITY', points: 25, message: 'Multiple submissions' }],
            },
            riskReview: null,
          },
        ],
        pagination: { page: 1, totalPages: 1, total: 1 },
      },
    });
    riskApi.getAdminRiskDonationDetail.mockResolvedValue({
      data: {
        _id: 'don-99',
        donationCode: 'DON-HIGH-99',
        status: 'under_verification',
        donor: { name: 'Test Donor', email: 'test@example.com', accountStatus: 'active' },
        donorAggregate: { totalSubmittedDonations: 5, flaggedLast30d: 2, autoRejectedItems: 0, pharmacistRejectedItems: 0 },
        items: [],
        riskAssessment: {
          score: 70,
          level: 'high',
          signals: [{ code: 'HIGH_SUBMISSION_VELOCITY', points: 25, message: 'Multiple submissions' }],
        },
        riskReview: null,
        riskReviewHistory: [],
      },
    });

    render(
      <MemoryRouter initialEntries={['/admin/risk/don-99']}>
        <Routes>
          <Route path="/admin/risk" element={<AdminRiskPage />} />
          <Route path="/admin/risk/:donationId" element={<AdminRiskPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('DON-HIGH-99').length).toBeGreaterThanOrEqual(1));
    expect(screen.getByText(/Risk scores never block any user or donation automatically/i)).toBeInTheDocument();
    expect(screen.getByText(/\+25 pts/i)).toBeInTheDocument();
    expect(screen.getByText('Open user management')).toBeInTheDocument();
  });
});
