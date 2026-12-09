import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getTransferById: vi.fn(),
  generateHandoverToken: vi.fn(),
  lookupHandoverTransfer: vi.fn(),
  releaseHandoverScan: vi.fn(),
  receiveTransferItems: vi.fn(),
  downloadReceiptPdf: vi.fn(),
  getPublicConfig: vi.fn(),
  getNotifications: vi.fn(),
  markNotificationAsRead: vi.fn(),
  markAllNotificationsAsRead: vi.fn(),
}));

vi.mock('../api/transfer.api', () => ({
  getTransferById: mocks.getTransferById,
  generateHandoverToken: mocks.generateHandoverToken,
  lookupHandoverTransfer: mocks.lookupHandoverTransfer,
  releaseHandoverScan: mocks.releaseHandoverScan,
  receiveTransferItems: mocks.receiveTransferItems,
  downloadReceiptPdf: mocks.downloadReceiptPdf,
  default: {
    getTransferById: mocks.getTransferById,
    generateHandoverToken: mocks.generateHandoverToken,
    lookupHandoverTransfer: mocks.lookupHandoverTransfer,
    releaseHandoverScan: mocks.releaseHandoverScan,
    receiveTransferItems: mocks.receiveTransferItems,
    downloadReceiptPdf: mocks.downloadReceiptPdf,
  },
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: mocks.getPublicConfig,
}));

vi.mock('../api/notification.api', () => ({
  getNotifications: mocks.getNotifications,
  markNotificationAsRead: mocks.markNotificationAsRead,
  markAllNotificationsAsRead: mocks.markAllNotificationsAsRead,
}));

vi.mock('../components/transfer/QrScanner', () => ({
  default: ({ onScanSuccess }) => (
    <button
      type="button"
      onClick={() => onScanSuccess('MEDIBRIDGE:HANDOVER:TRF-2026-100:ABCDE-FGHIJ')}
    >
      Simulate QR Scan
    </button>
  ),
}));

import HandoverPassPanel from '../components/transfer/HandoverPassPanel';
import NotificationsBell from '../components/common/NotificationsBell';
import NgoHandoverScanPage from '../pages/ngo/NgoHandoverScanPage';

const baseTransfer = (overrides = {}) => ({
  _id: 'tr-1',
  transferCode: 'TRF-2026-100',
  status: 'scheduled',
  organizationId: { _id: 'org-1', name: 'Hope Care NGO' },
  items: [
    {
      _id: 'item-1',
      medicineId: 'med-1',
      medicineCode: 'MED-1',
      snapshot: { name: 'Paracetamol 500mg', quantity: 10, unit: 'strip', batchNumber: 'B1', expiryDate: '2028-01-01' },
      status: 'pending',
    },
    {
      _id: 'item-2',
      medicineId: 'med-2',
      medicineCode: 'MED-2',
      snapshot: { name: 'Amoxicillin 250mg', quantity: 5, unit: 'strip', batchNumber: 'B2', expiryDate: '2028-01-01' },
      status: 'pending',
    },
  ],
  handoverStatus: {
    state: 'active',
    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    serverTime: new Date().toISOString(),
  },
  ...overrides,
});

describe('Real-Time Handover Donor Panel, Polling, NGO Hold & Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPublicConfig.mockResolvedValue({
      data: { handoverTokenTtlMinutes: 15, handoverScanHoldMinutes: 10 },
    });
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('renders active, scanned (countdown & QR hidden), used (full + partial), expired and cancelled states cleanly', async () => {
    const tActive = baseTransfer();
    const { rerender } = render(
      <MemoryRouter>
        <HandoverPassPanel
          transfer={tActive}
          initialToken="ABCDE-FGHIJ"
          initialExpiresAt={tActive.handoverStatus.expiresAt}
          pollIntervalMs={60000}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId('handover-active-qr')).toBeInTheDocument();
    expect(screen.getByText('ABCDE-FGHIJ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Generate new QR/i })).toBeInTheDocument();

    // Scanned state: QR & active countdown hidden; organization name + waiting message visible
    rerender(
      <MemoryRouter>
        <HandoverPassPanel
          transfer={baseTransfer({
            handoverStatus: {
              state: 'scanned',
              scanExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
              scannedByOrganizationName: 'Hope Care NGO',
              serverTime: new Date().toISOString(),
            },
          })}
          initialToken="ABCDE-FGHIJ"
          pollIntervalMs={60000}
        />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('handover-active-qr')).not.toBeInTheDocument();
    expect(screen.queryByText('ABCDE-FGHIJ')).not.toBeInTheDocument();
    expect(screen.getByTestId('handover-scanned-panel')).toBeInTheDocument();
    expect(screen.getByText(/QR scanned by Hope Care NGO/i)).toBeInTheDocument();
    expect(screen.getByText(/Verifying your medicines, please wait/i)).toBeInTheDocument();
    expect(screen.getByText(/Keep this screen open/i)).toBeInTheDocument();

    // Used / partially_completed state shows partial action + per-item outcomes
    rerender(
      <MemoryRouter>
        <HandoverPassPanel
          transfer={baseTransfer({
            status: 'partially_completed',
            items: [
              {
                _id: 'item-1',
                medicineId: 'med-1',
                medicineCode: 'MED-1',
                snapshot: { name: 'Paracetamol 500mg', quantity: 10, unit: 'strip' },
                status: 'received',
                receivedQuantity: 10,
              },
              {
                _id: 'item-2',
                medicineId: 'med-2',
                medicineCode: 'MED-2',
                snapshot: { name: 'Amoxicillin 250mg', quantity: 5, unit: 'strip' },
                status: 'pending',
              },
            ],
            handoverStatus: {
              state: 'used',
              usedAt: new Date().toISOString(),
              serverTime: new Date().toISOString(),
            },
          })}
          initialToken="ABCDE-FGHIJ"
          pollIntervalMs={60000}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId('handover-verified-panel')).toBeInTheDocument();
    expect(screen.getByText(/Handover partially verified/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Generate new QR for remaining items/i })
    ).toBeInTheDocument();

    // Full completed verified screen
    rerender(
      <MemoryRouter>
        <HandoverPassPanel
          transfer={baseTransfer({
            status: 'completed',
            completedAt: new Date().toISOString(),
            items: [
              {
                _id: 'item-1',
                medicineId: 'med-1',
                medicineCode: 'MED-1',
                snapshot: { name: 'Paracetamol 500mg', quantity: 10, unit: 'strip' },
                status: 'received',
                receivedQuantity: 10,
              },
              {
                _id: 'item-2',
                medicineId: 'med-2',
                medicineCode: 'MED-2',
                snapshot: { name: 'Amoxicillin 250mg', quantity: 5, unit: 'strip' },
                status: 'rejected',
                reasonCode: 'PACKAGING_DAMAGED',
              },
            ],
            handoverStatus: {
              state: 'used',
              usedAt: new Date().toISOString(),
              serverTime: new Date().toISOString(),
            },
          })}
          pollIntervalMs={60000}
        />
      </MemoryRouter>
    );

    expect(screen.getByText(/Handover verified successfully/i)).toBeInTheDocument();
    expect(screen.getByText(/Back to handovers/i)).toBeInTheDocument();
    expect(screen.getByText(/Rejected \(packaging damaged\)/i)).toBeInTheDocument();

    // Expired state
    rerender(
      <MemoryRouter>
        <HandoverPassPanel
          transfer={baseTransfer({
            handoverStatus: { state: 'expired', serverTime: new Date().toISOString() },
          })}
          pollIntervalMs={60000}
        />
      </MemoryRouter>
    );
    expect(screen.getByTestId('handover-expired-panel')).toBeInTheDocument();
    expect(screen.getByText(/The QR expired/i)).toBeInTheDocument();

    // Cancelled state
    rerender(
      <MemoryRouter>
        <HandoverPassPanel
          transfer={baseTransfer({
            handoverStatus: { state: 'cancelled', serverTime: new Date().toISOString() },
          })}
          pollIntervalMs={60000}
        />
      </MemoryRouter>
    );
    expect(screen.getByTestId('handover-cancelled-panel')).toBeInTheDocument();
    expect(screen.getByText(/The organization cancelled the scan/i)).toBeInTheDocument();
  });

  it('polls every 2s, pauses when tab hidden, resumes on visibilitychange, keeps state on error, and stops on terminal state', async () => {
    vi.useFakeTimers();

    const activeTr = baseTransfer();
    const scannedTr = baseTransfer({
      handoverStatus: {
        state: 'scanned',
        scanExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        scannedByOrganizationName: 'Hope Care NGO',
        serverTime: new Date().toISOString(),
      },
    });
    const completedTr = baseTransfer({
      status: 'completed',
      completedAt: new Date().toISOString(),
      handoverStatus: {
        state: 'used',
        usedAt: new Date().toISOString(),
        serverTime: new Date().toISOString(),
      },
    });

    mocks.getTransferById
      .mockResolvedValueOnce({ data: scannedTr })
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce({ data: completedTr });

    render(
      <MemoryRouter>
        <HandoverPassPanel
          transfer={activeTr}
          initialToken="ABCDE-FGHIJ"
          initialExpiresAt={activeTr.handoverStatus.expiresAt}
          pollIntervalMs={2000}
        />
      </MemoryRouter>
    );

    // Advance 2s -> transitions active -> scanned
    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    expect(screen.getByTestId('handover-scanned-panel')).toBeInTheDocument();
    expect(mocks.getTransferById).toHaveBeenCalledTimes(1);

    // Advance 2s -> network error keeps scanned screen and shows reconnecting note
    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    expect(screen.getByTestId('handover-scanned-panel')).toBeInTheDocument();
    expect(screen.getByText(/Reconnecting/i)).toBeInTheDocument();

    // Hide tab -> polling skips
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await act(async () => {
      vi.advanceTimersByTime(4000);
      await Promise.resolve();
    });
    expect(mocks.getTransferById).toHaveBeenCalledTimes(2);

    // Tab becomes visible -> immediate poll completes handover -> 'used'
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
    expect(screen.getByTestId('handover-verified-panel')).toBeInTheDocument();
    expect(mocks.getTransferById).toHaveBeenCalledTimes(3);

    // Further timer ticks must NOT poll once terminal state reached
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
    });
    expect(mocks.getTransferById).toHaveBeenCalledTimes(3);
  });

  it('opens donor handover detail page when HANDOVER_QR_SCANNED notification is clicked', async () => {
    mocks.getNotifications.mockResolvedValue({
      data: {
        unreadCount: 1,
        notifications: [
          {
            _id: 'n-1',
            type: 'handover_qr_scanned',
            title: 'Handover QR Scanned',
            message: 'Your QR was scanned by Hope Care NGO. Verification in progress.',
            link: '/donor/handovers/tr-1',
            isRead: false,
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });
    mocks.markNotificationAsRead.mockResolvedValue({ data: {} });

    render(
      <MemoryRouter initialEntries={['/donor/dashboard']}>
        <NotificationsBell />
        <Routes>
          <Route path="/donor/dashboard" element={<div>Dashboard</div>} />
          <Route path="/donor/handovers/:id" element={<div>Donor Handover Target Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByLabelText('View notifications'));
    const notifItem = await screen.findByText(/Your QR was scanned by Hope Care NGO/i);
    fireEvent.click(notifItem);

    expect(await screen.findByText('Donor Handover Target Page')).toBeInTheDocument();
  });

  it('renders hold timer and Cancel scan release flow on NgoHandoverScanPage', async () => {
    const scannedPayload = baseTransfer({
      donor: { displayName: 'Aarav K.' },
      donationId: { pickupAddress: { area: 'Dadar', city: 'Mumbai', state: 'Maharashtra', pincode: '400014' } },
      handoverStatus: {
        state: 'scanned',
        scanExpiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
        scannedByOrganizationName: 'Hope Care NGO',
        serverTime: new Date().toISOString(),
      },
    });

    mocks.lookupHandoverTransfer.mockResolvedValue({ data: scannedPayload });
    mocks.releaseHandoverScan.mockResolvedValue({
      data: { handoverStatus: { state: 'cancelled' } },
    });

    render(
      <MemoryRouter>
        <NgoHandoverScanPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('Simulate QR Scan'));
    expect(await screen.findByTestId('ngo-hold-timer')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cancel scan/i }));
    expect(await screen.findByText(/Cancel verification scan\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Yes, cancel scan/i }));
    await waitFor(() => {
      expect(mocks.releaseHandoverScan).toHaveBeenCalledWith('TRF-2026-100');
    });
    expect(await screen.findByText(/Verification scan for TRF-2026-100 cancelled/i)).toBeInTheDocument();
  });
});
