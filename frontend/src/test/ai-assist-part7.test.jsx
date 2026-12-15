import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import * as anomalyApi from '../api/anomaly.api';
import AdminAnomaliesPage from '../pages/admin/AdminAnomaliesPage';

const mockConfigState = {
  config: {
    features: {
      anomalyAlerts: true,
    },
  },
  loading: false,
};

vi.mock('../hooks/usePublicConfig', () => ({
  default: () => mockConfigState,
  usePublicConfig: () => mockConfigState,
  useFeatureEnabled: (key) => ({
    enabled: mockConfigState.config?.features?.[key] !== false,
    loading: false,
  }),
}));

vi.mock('../api/anomaly.api', () => ({
  getAdminAnomalies: vi.fn(),
  updateAdminAnomaly: vi.fn(),
}));

describe('AI Assist Pack Part 7: Admin Anomaly Alerts UI', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockConfigState.config.features.anomalyAlerts = true;
    await i18n.changeLanguage('en');
  });

  it('shows honest empty state and baseline health notice when baseline has < 14 days', async () => {
    anomalyApi.getAdminAnomalies.mockResolvedValue({
      data: {
        alerts: [],
        summary: { open: 0, criticalOpen: 0, acknowledged: 0, resolved: 0, autoResolved: 0 },
        baselineHealth: { collectedDays: 5, requiredDays: 14, ready: false },
      },
    });

    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminAnomaliesPage />
        </MemoryRouter>
      </I18nextProvider>
    );

    const healthBanner = await screen.findByTestId('anomaly-baseline-health');
    expect(healthBanner).toHaveTextContent(
      'Alerts start after 14 days of data: 5 of 14 days collected.'
    );
    expect(screen.getByTestId('anomalies-empty-state')).toHaveTextContent(
      'No unusual activity detected'
    );
  });

  it('renders anomaly cards with mini chart, deep link, Acknowledge/Resolve workflow, hi/mr translations, and respects flag off', async () => {
    anomalyApi.getAdminAnomalies.mockResolvedValue({
      data: {
        alerts: [
          {
            _id: 'anm-1',
            alertCode: 'ANM-2026-000001',
            type: 'queue_backlog',
            severity: 'warning',
            metric: 'oldest_waiting_hours',
            value: 62,
            baseline: 48,
            threshold: 48,
            status: 'open',
            messageKey: 'admin:anomalies.messages.queue_backlog',
            params: {
              pendingCount: 4,
              oldestWaitingHours: 62,
              flaggedWaitingCount: 1,
              thresholdHours: 48,
            },
            lastSeenAt: new Date().toISOString(),
            note: '',
          },
        ],
        summary: { open: 1, criticalOpen: 0, acknowledged: 0, resolved: 0, autoResolved: 0 },
        baselineHealth: { collectedDays: 14, requiredDays: 14, ready: true },
      },
    });
    anomalyApi.updateAdminAnomaly.mockResolvedValue({
      data: { alert: { _id: 'anm-1', status: 'acknowledged' } },
    });

    const view = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminAnomaliesPage />
        </MemoryRouter>
      </I18nextProvider>
    );

    const card = await screen.findByTestId('anomaly-card-ANM-2026-000001');
    expect(card).toHaveTextContent('Verification Queue Backlog');
    expect(card).toHaveTextContent('4 donation(s) waiting verification; oldest wait is 62h');
    expect(screen.getByTestId('anomaly-mini-chart')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open related view/i })).toHaveAttribute(
      'href',
      '/admin/verification'
    );

    fireEvent.click(screen.getByTestId('ack-btn-ANM-2026-000001'));
    const input = await screen.findByPlaceholderText(/Record observation/i);
    fireEvent.change(input, { target: { value: 'Assigned extra reviewer.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(anomalyApi.updateAdminAnomaly).toHaveBeenCalledWith('anm-1', {
        action: 'acknowledge',
        note: 'Assigned extra reviewer.',
      });
    });

    await i18n.changeLanguage('hi');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('असामान्य गतिविधि अलर्ट');
    await i18n.changeLanguage('mr');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('असामान्य हालचाल सतर्कता');
    view.unmount();

    await i18n.changeLanguage('en');
    mockConfigState.config.features.anomalyAlerts = false;
    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminAnomaliesPage />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.getByText(/Anomaly alerts are currently disabled/i)).toBeInTheDocument();
  });
});
