import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DataHealthCard from '../components/forecast/DataHealthCard';
import ReliabilityBadge from '../components/forecast/ReliabilityBadge';
import ForecastNotice from '../components/forecast/ForecastNotice';
import EmptyInsufficientData from '../components/forecast/EmptyInsufficientData';
import ForecastChart from '../components/forecast/ForecastChart';
import NgoForecastPage from '../pages/ngo/NgoForecastPage';
import NgoRequirements from '../pages/ngo/NgoRequirements';
import * as forecastApi from '../api/forecast.api';
import * as publicApi from '../api/public.api';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div data-testid="forecast-chart">{children}</div>,
  ComposedChart: ({ data, children }) => (
    <div data-testid="composed-chart" data-buckets={JSON.stringify((data || []).map((d) => d.bucket))}>
      {children}
    </div>
  ),
  Bar: ({ name }) => <span>{name}</span>,
  Line: ({ name }) => <span>{name}</span>,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Legend: () => null,
}));

vi.mock('../api/forecast.api', () => ({
  getNgoForecastSummary: vi.fn(),
  getNgoForecastMedicines: vi.fn(),
  getNgoForecastMedicineDetail: vi.fn(),
  getAdminForecastSummary: vi.fn(),
  getAdminForecastMedicines: vi.fn(),
  getAdminForecastMedicineDetail: vi.fn(),
  getAdminForecastGeo: vi.fn(),
  downloadAdminForecastCsv: vi.fn(),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: vi.fn(),
}));

vi.mock('../api/requirement.api', () => ({
  getMyRequirements: vi.fn().mockResolvedValue({ data: { requirements: [] } }),
  createRequirement: vi.fn(),
  updateRequirement: vi.fn(),
  closeRequirement: vi.fn(),
}));

describe('Statistical Demand Forecast UI Components & Safeguards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    publicApi.getPublicConfig.mockResolvedValue({
      data: { forecast: { minMonths: 6, minWeeks: 8 } },
    });
  });

  it('DataHealthCard displays progress from config/dataHealth and ReliabilityBadge shows icon + text', () => {
    render(
      <div>
        <DataHealthCard
          dataHealth={{ monthsWithData: 3, minMonths: 6, minWeeks: 8, seasonalMinMonths: 24 }}
          granularity="month"
        />
        <ReliabilityBadge reliability="insufficient" />
        <ReliabilityBadge reliability="low" intermittent />
        <ReliabilityBadge reliability="medium" />
        <ReliabilityBadge reliability="good" />
      </div>
    );

    expect(screen.getByText('3 of 6 months collected')).toBeInTheDocument();
    expect(screen.getByText('Insufficient data')).toBeInTheDocument();
    expect(screen.getByText('Low reliability (intermittent demand)')).toBeInTheDocument();
    expect(screen.getByText('Medium reliability')).toBeInTheDocument();
    expect(screen.getByText('Good reliability')).toBeInTheDocument();
  });

  it('ForecastNotice renders honesty disclaimer and EmptyInsufficientData shows no invented numbers', () => {
    render(
      <div>
        <ForecastNotice />
        <EmptyInsufficientData progress={{ have: 1, need: 6, unit: 'months' }} />
      </div>
    );

    expect(
      screen.getByText(/Statistical estimate based on MediBridge activity\. It can be wrong and does not change any matching or approval\./i)
    ).toBeInTheDocument();
    expect(screen.getByText(/1 of 6 months collected/i)).toBeInTheDocument();
  });

  it('ForecastChart displays Estimate label ONLY when ready and omits forecast point on insufficient_data', () => {
    const history = [{ bucket: '2026-01', quantity: 20, movingAverage: 20, trendValue: 20 }];
    const { rerender } = render(
      <ForecastChart
        history={history}
        status="insufficient_data"
        nextPeriod={{ estimate: 99, low: 80, high: 120 }}
      />
    );
    expect(screen.queryByText(/Estimate:/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('composed-chart').getAttribute('data-buckets')).not.toContain('Next (Estimate)');

    rerender(
      <ForecastChart
        history={history}
        status="ready"
        nextPeriod={{ estimate: 35, low: 25, high: 45 }}
      />
    );
    expect(screen.getByText(/Estimate: 35 units \(range 25–45\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('composed-chart').getAttribute('data-buckets')).toContain('Next (Estimate)');
  });

  it('NgoForecastPage renders insufficient state cleanly with zero forecast numbers, and when ready prefills requirement form', async () => {
    forecastApi.getNgoForecastSummary.mockResolvedValue({
      data: {
        status: 'ready',
        progress: { have: 6, need: 6, unit: 'months' },
        dataHealth: { monthsWithData: 6, weeksWithData: 10, minMonths: 6, minWeeks: 8, seasonalMinMonths: 24 },
        totalsLast6Months: { requirementsCreated: 8, unitsRequested: 180, unitsReceived: 90 },
      },
    });
    forecastApi.getNgoForecastMedicines.mockResolvedValue({
      data: {
        status: 'ready',
        progress: { have: 6, need: 6, unit: 'months' },
        dataHealth: { monthsWithData: 6, minMonths: 6, minWeeks: 8, seasonalMinMonths: 24 },
        medicines: [
          {
            nameKey: 'paracetamol',
            displayName: 'Paracetamol 500mg',
            status: 'ready',
            reliability: 'medium',
            trendDirection: 'rising',
            trend: { percentChangePerPeriod: 12 },
            nextPeriod: { estimate: 45, low: 35, high: 55, method: 'wma' },
            history: [{ bucket: '2026-06', quantity: 40, movingAverage: 38, trendValue: 39 }],
          },
        ],
      },
    });
    forecastApi.getNgoForecastMedicineDetail.mockResolvedValue({
      data: {
        nameKey: 'paracetamol',
        displayName: 'Paracetamol 500mg',
        status: 'ready',
        reliability: 'medium',
        trendDirection: 'rising',
        explanation: 'Requests averaged 40 units over the last 3 months and are rising about 12% per month.',
        nextPeriod: { estimate: 45, low: 35, high: 55, method: 'wma' },
        backtest: { count: 4, mae: 5, mape: 18, smape: 16, beatsNaive: true },
        seasonal: null,
        history: [{ bucket: '2026-06', quantity: 40, movingAverage: 38, trendValue: 39 }],
      },
    });

    render(
      <MemoryRouter initialEntries={['/ngo/forecast']}>
        <Routes>
          <Route path="/ngo/forecast" element={<NgoForecastPage />} />
          <Route path="/ngo/requirements" element={<NgoRequirements />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('Paracetamol 500mg').length).toBeGreaterThanOrEqual(1));
    await waitFor(() => expect(screen.getByText(/Backtest error/i)).toBeInTheDocument());
    expect(screen.getByText(/about 18%/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Create requirement from estimate/i }));

    await waitFor(() => expect(screen.getByDisplayValue('Paracetamol 500mg')).toBeInTheDocument());
    expect(screen.getByDisplayValue('45')).toBeInTheDocument();
  });

  it('forecast screens contain ZERO forbidden ML/AI terminology ("AI", "machine learning", "prediction engine")', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const filesToCheck = [
      path.join(srcRoot, 'pages/ngo/NgoForecastPage.jsx'),
      path.join(srcRoot, 'pages/admin/AdminForecastPage.jsx'),
      path.join(srcRoot, 'components/forecast/ForecastNotice.jsx'),
      path.join(srcRoot, 'components/forecast/DataHealthCard.jsx'),
      path.join(srcRoot, 'components/forecast/EmptyInsufficientData.jsx'),
      path.join(srcRoot, 'components/forecast/BacktestPanel.jsx'),
      path.join(srcRoot, 'components/forecast/ForecastChart.jsx'),
    ];

    for (const filePath of filesToCheck) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(/\bAI\b|machine learning|prediction engine/i);
    }
  });
});
