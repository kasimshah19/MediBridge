import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import HelpWidget from '../components/help/HelpWidget';
import AdminAnalyticsPage from '../pages/admin/AdminAnalyticsPage';
import * as helpApi from '../api/help.api';
import analyticsApi from '../api/analytics.api';

const mockUserState = {
  user: { _id: 'u1', name: 'Asha Donor', role: 'donor', language: 'en' },
};

const mockConfigState = {
  config: {
    features: {
      helpAssistant: true,
      categories: false,
      matchRanking: false,
    },
  },
  loading: false,
};

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async (orig) => {
  const mod = await orig();
  return {
    ...mod,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockUserState,
}));

vi.mock('../hooks/usePublicConfig', () => ({
  default: () => mockConfigState,
  usePublicConfig: () => mockConfigState,
  useFeatureEnabled: (key) => ({
    enabled: mockConfigState.config?.features?.[key] !== false,
    loading: false,
  }),
}));

vi.mock('../api/help.api', () => ({
  askHelp: vi.fn(),
  sendHelpFeedback: vi.fn().mockResolvedValue({ data: { recorded: true } }),
  getAdminHelpStats: vi.fn(),
  default: {
    askHelp: vi.fn(),
    sendHelpFeedback: vi.fn(),
    getAdminHelpStats: vi.fn(),
  },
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
    getCategories: vi.fn(),
  },
}));

describe('AI Assist Pack Part 10: Rule-Based Help Assistant UI', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockUserState.user = { _id: 'u1', name: 'Asha Donor', role: 'donor', language: 'en' };
    mockConfigState.config.features.helpAssistant = true;
    await i18n.changeLanguage('en');

    helpApi.getAdminHelpStats.mockResolvedValue({
      data: {
        windowDays: 30,
        totalAsks: 12,
        unansweredCount: 2,
        helpfulRatioPct: 80,
        topIntents: [{ intentId: 'why_rejected', askCount: 6, helpfulYes: 4, helpfulNo: 1 }],
      },
    });
    helpApi.default.getAdminHelpStats = helpApi.getAdminHelpStats;

    analyticsApi.getOverview.mockResolvedValue({ data: { current: {}, change: {} } });
    analyticsApi.getTimeSeries.mockResolvedValue({ data: { series: [] } });
    analyticsApi.getFunnel.mockResolvedValue({ data: { steps: [] } });
    analyticsApi.getRejections.mockResolvedValue({
      data: { autoScreening: [], pharmacist: [], receipt: [] },
    });
    analyticsApi.getExpiry.mockResolvedValue({ data: { distribution: {}, timeline: [] } });
    analyticsApi.getTopMedicines.mockResolvedValue({ data: { mostDonated: [], mostRequested: [] } });
    analyticsApi.getOrganizations.mockResolvedValue({ data: { organizations: [] } });
    analyticsApi.getPharmacists.mockResolvedValue({ data: { pharmacists: [] } });
    analyticsApi.getGeo.mockResolvedValue({ data: { donationCities: [] } });
    analyticsApi.getSystem.mockResolvedValue({ data: { collections: {}, security: {} } });
  });

  it('opens Help dialog, shows automated disclosure + quick actions, displays stored reason codes & sends feedback', async () => {
    helpApi.askHelp.mockResolvedValue({
      data: {
        intent: 'why_rejected',
        disclaimer: 'This is an automated help guide, not medical advice.',
        feedbackAllowed: true,
        answerBlocks: [
          {
            type: 'item_reason',
            donationCode: 'DON-2026-000101',
            medicineName: 'Cetzine 10mg',
            reasons: [
              {
                code: 'PACKAGING_COMPROMISED',
                stage: 'pharmacist',
                explanation: 'Packaging compromised or opened',
              },
            ],
          },
        ],
        actions: [{ id: 'open_disposal', route: '/disposal', label: 'Dispose safely guide' }],
        topSuggestions: [],
      },
    });

    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <HelpWidget />
        </MemoryRouter>
      </I18nextProvider>
    );

    const helpBtn = screen.getByTestId('dashboard-help-btn');
    expect(helpBtn).toHaveTextContent('Help');
    fireEvent.click(helpBtn);

    expect(screen.getByTestId('help-disclaimer')).toHaveTextContent(
      'This is an automated help guide, not medical advice.'
    );

    // Quick-action navigation works
    fireEvent.click(screen.getByTestId('help-quick-nearby-ngos'));
    expect(mockNavigate).toHaveBeenCalledWith('/donor/nearby');

    fireEvent.click(screen.getByTestId('dashboard-help-btn'));
    fireEvent.click(screen.getByTestId('help-topic-why_rejected'));

    const answer = await screen.findByTestId('help-answer-0');
    expect(answer).toHaveTextContent('PACKAGING_COMPROMISED');
    expect(answer).toHaveTextContent('DON-2026-000101');

    fireEvent.click(screen.getByTestId('help-feedback-yes-0'));
    expect(helpApi.sendHelpFeedback).toHaveBeenCalledWith({
      intentId: 'why_rejected',
      helpful: true,
    });
    expect(screen.getByTestId('help-feedback-thanks-0')).toBeInTheDocument();
  });

  it('renders emergency 112 response, Hindi/Marathi localization, NGO/Pharmacist role topics, and hides when flag=false', async () => {
    helpApi.askHelp.mockResolvedValue({
      data: {
        intent: 'safety_emergency',
        disclaimer: 'This is an automated help guide, not medical advice.',
        feedbackAllowed: false,
        answerBlocks: [
          {
            type: 'emergency',
            title: 'Medical Emergency — Call 112',
            body: 'Call 112 immediately.',
          },
        ],
        actions: [{ id: 'call_112', href: 'tel:112', label: 'Call 112 (Emergency)' }],
      },
    });

    const { rerender } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <HelpWidget />
        </MemoryRouter>
      </I18nextProvider>
    );

    fireEvent.click(screen.getByTestId('dashboard-help-btn'));
    fireEvent.change(screen.getByTestId('help-question-input'), {
      target: { value: 'overdose emergency help' },
    });
    fireEvent.click(screen.getByTestId('help-send-btn'));

    const emgAnswer = await screen.findByTestId('help-answer-0');
    expect(emgAnswer).toHaveTextContent('Call 112');
    expect(screen.getByRole('link', { name: /Call 112/i })).toHaveAttribute('href', 'tel:112');

    // Switch role to NGO -> FAQ topics shown without donor quick actions
    mockUserState.user = { _id: 'u2', name: 'Clinic Rep', role: 'ngo', language: 'hi' };
    await i18n.changeLanguage('hi');
    rerender(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <HelpWidget />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.getByTestId('dashboard-help-btn')).toHaveTextContent('मदद');
    expect(screen.queryByTestId('help-quick-latest-donation')).not.toBeInTheDocument();
    expect(screen.getByTestId('help-topic-faq_ngo_handover_scan')).toBeInTheDocument();

    // Marathi check
    await i18n.changeLanguage('mr');
    expect(screen.getByTestId('dashboard-help-btn')).toHaveTextContent('मदत');

    // Feature flag disabled hides Help button completely
    mockConfigState.config.features.helpAssistant = false;
    rerender(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <HelpWidget />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.queryByTestId('dashboard-help-btn')).not.toBeInTheDocument();
  });

  it('renders counts-only Admin Help Assistant stats on AdminAnalyticsPage and hides when flag=false', async () => {
    const { rerender } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminAnalyticsPage />
        </MemoryRouter>
      </I18nextProvider>
    );

    const card = await screen.findByTestId('admin-help-stats');
    expect(card).toHaveTextContent('12 asks');
    expect(card).toHaveTextContent('2 unanswered');
    expect(card).toHaveTextContent('80% helpful');
    expect(card).toHaveTextContent('why_rejected');

    mockConfigState.config.features.helpAssistant = false;
    rerender(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminAnalyticsPage />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.queryByTestId('admin-help-stats')).not.toBeInTheDocument();
  });
});
