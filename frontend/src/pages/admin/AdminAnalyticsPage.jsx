import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import DensitySwitch from '../../components/maps/DensitySwitch';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  Calendar,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Package,
  Pill,
  ShieldCheck,
  CheckCircle2,
  HeartHandshake,
  Truck,
  Clock,
  Users,
  Building2,
  AlertTriangle,
  Server,
  Lock,
  MapPin,
  FileSpreadsheet,
  Download,
  ChevronDown,
} from 'lucide-react';
import analyticsApi from '../../api/analytics.api';
import reportApi from '../../api/report.api';
import usePageMeta from '../../hooks/usePageMeta';
import toast from 'react-hot-toast';
import { formatNumberIndian, formatPercent, formatDateIST } from '../../utils/format';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';

const PRESETS = [
  { id: '7d', label: '7 Days', days: 7 },
  { id: '30d', label: '30 Days', days: 30 },
  { id: '90d', label: '90 Days', days: 90 },
  { id: 'year', label: 'This Year', days: 'ytd' },
];

const COLORS = ['#0F766E', '#525252', '#D97706', '#DC2626', '#737373', '#16A34A'];
const PRIORITY_COLORS = {
  critical: '#DC2626',
  high: '#D97706',
  medium: '#0F766E',
  normal: '#16A34A',
};

export default function AdminAnalyticsPage() {
  usePageMeta({ title: 'Admin Analytics', noIndex: true });

  const [controlsOpen, setControlsOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialFrom = searchParams.get('from');
  const initialTo = searchParams.get('to');

  const [selectedPreset, setSelectedPreset] = useState(
    initialFrom && initialTo ? 'custom' : 30
  );
  const [customRange, setCustomRange] = useState({
    from:
      initialFrom ||
      new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    to: initialTo || new Date().toISOString().slice(0, 10),
  });
  const [isCustom, setIsCustom] = useState(Boolean(initialFrom && initialTo));
  const [exportOpen, setExportOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Analytics data states
  const [overview, setOverview] = useState(null);
  const [timeSeries, setTimeSeries] = useState([]);
  const [tsMetric, setTsMetric] = useState(searchParams.get('metric') || 'donations');
  const [tsInterval, setTsInterval] = useState(searchParams.get('interval') || 'day');
  const [funnel, setFunnel] = useState([]);
  const [rejections, setRejections] = useState({ autoScreening: [], pharmacist: [], receipt: [] });
  const [rejectionTab, setRejectionTab] = useState('pharmacist');
  const [expiryData, setExpiryData] = useState(null);
  const [topMedicines, setTopMedicines] = useState({ mostDonated: [], mostRequested: [] });
  const [organizations, setOrganizations] = useState([]);
  const [pharmacists, setPharmacists] = useState([]);
  const [geoData, setGeoData] = useState({ donationCities: [], mapPoints: [] });
  const [systemHealth, setSystemHealth] = useState(null);

  // Active query range
  const queryParams = useMemo(() => {
    if (isCustom) {
      return { from: customRange.from, to: customRange.to };
    }
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    if (selectedPreset === 'ytd') {
      const jan1 = new Date(Date.UTC(now.getUTCFullYear(), 0, 1)).toISOString().slice(0, 10);
      return { from: jan1, to };
    }
    const daysNum = typeof selectedPreset === 'number' ? selectedPreset : 30;
    const from = new Date(Date.now() - daysNum * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    return { from, to };
  }, [selectedPreset, isCustom, customRange]);

  // Keep URL query params synced with active filter range & metric/interval
  useEffect(() => {
    setSearchParams(
      {
        from: queryParams.from,
        to: queryParams.to,
        interval: tsInterval,
        metric: tsMetric,
      },
      { replace: true }
    );
  }, [queryParams.from, queryParams.to, tsInterval, tsMetric, setSearchParams]);

  const handleQuickExport = async (type, format) => {
    setExportOpen(false);
    try {
      await reportApi.downloadReport(type, {
        format,
        from: queryParams.from,
        to: queryParams.to,
      });
      toast.success(`Downloaded ${type} (${format.toUpperCase()})`);
    } catch {
      toast.error('Failed to export report. Please try again.');
    }
  };

  const loadAllAnalytics = async (isRefetch = false) => {
    try {
      if (isRefetch) setRefreshing(true);
      else setLoading(true);
      setError(null);

      const [
        overviewRes,
        tsRes,
        funnelRes,
        rejectionsRes,
        expiryRes,
        topMedsRes,
        orgsRes,
        pharmaRes,
        geoRes,
        systemRes,
      ] = await Promise.all([
        analyticsApi.getOverview(queryParams),
        analyticsApi.getTimeSeries({ ...queryParams, metric: tsMetric, interval: tsInterval }),
        analyticsApi.getFunnel(queryParams),
        analyticsApi.getRejections(queryParams),
        analyticsApi.getExpiry(),
        analyticsApi.getTopMedicines(8),
        analyticsApi.getOrganizations({ ...queryParams, limit: 10 }),
        analyticsApi.getPharmacists(queryParams),
        analyticsApi.getGeo(queryParams),
        analyticsApi.getSystem(),
      ]);

      setOverview(overviewRes.data);
      setTimeSeries(tsRes.data.series || []);
      setFunnel(funnelRes.data.steps || []);
      setRejections(rejectionsRes.data);
      setExpiryData(expiryRes.data);
      setTopMedicines(topMedsRes.data);
      setOrganizations(orgsRes.data.organizations || []);
      setPharmacists(pharmaRes.data.pharmacists || []);
      setGeoData(geoRes.data);
      setSystemHealth(systemRes.data);
    } catch (err) {
      console.error('Failed to load analytics:', err);
      setError(err.response?.data?.message || 'Failed to load platform analytics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAllAnalytics();
  }, [queryParams]);

  const handleMetricOrIntervalChange = async (metric, interval) => {
    try {
      setTsMetric(metric);
      setTsInterval(interval);
      const res = await analyticsApi.getTimeSeries({
        ...queryParams,
        metric,
        interval,
      });
      setTimeSeries(res.data.series || []);
    } catch (err) {
      console.error('Failed to update time series:', err);
    }
  };

  if (loading && !overview) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  const curr = overview?.current || {};
  const chg = overview?.change || {};

  return (
    <div className="space-y-6 pb-12">
      {/* Sticky Filter Header */}
      <div className="space-y-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 flex items-center gap-2">
            <span>Platform Analytics & Impact</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Real-time aggregate data across donations, clinical verifications, and transfers in IST
          </p>
        </div>

      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-3 md:p-4 md:sticky md:top-16 z-30">
        <div className="flex items-center gap-2 md:hidden">
          <label htmlFor="analytics-range" className="sr-only">Date range</label>
          <select id="analytics-range" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-sm" value={isCustom ? 'custom' : selectedPreset} onChange={event => {
            if (event.target.value === 'custom') { setIsCustom(true); setControlsOpen(true); }
            else { setIsCustom(false); setSelectedPreset(event.target.value === 'ytd' ? 'ytd' : Number(event.target.value)); }
          }}>
            {PRESETS.map(p => <option key={p.id} value={p.days}>{p.label}</option>)}
            <option value="custom">Custom dates</option>
          </select>
          <button type="button" className="h-9 rounded-lg border border-slate-300 px-3 text-xs focus-ring" aria-expanded={controlsOpen} aria-controls="analytics-controls" onClick={() => setControlsOpen(open => !open)}>{controlsOpen ? 'Hide controls' : 'More controls'}</button>
        </div>
        {/* Range Controls */}
        <div id="analytics-controls" className={`${controlsOpen ? 'flex mt-3' : 'hidden'} md:flex md:mt-0 flex-wrap items-center gap-2 w-full`}>
          <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-medium">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setIsCustom(false);
                  setSelectedPreset(p.days);
                }}
                className={`px-3 py-1.5 rounded-lg transition ${
                  !isCustom && selectedPreset === p.days
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              onClick={() => setIsCustom(true)}
              className={`px-3 py-1.5 rounded-lg transition ${
                isCustom ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Custom
            </button>
          </div>

          <select
            aria-label="Global trend interval"
            value={tsInterval}
            onChange={(e) => handleMetricOrIntervalChange(tsMetric, e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-xl bg-white text-xs font-medium text-slate-700 outline-none focus:border-teal-500"
          >
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-xl bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
            >
              <Download className="w-3.5 h-3.5 text-primary-700" />
              <span>Export</span>
              <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
            </button>
            {exportOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-xs">
                <button
                  onClick={() => handleQuickExport('platform-summary', 'pdf')}
                  className="w-full text-left px-3.5 py-2 hover:bg-teal-50 text-slate-700 font-medium"
                >
                  Executive Summary (PDF)
                </button>
                <button
                  onClick={() => handleQuickExport('donations', 'csv')}
                  className="w-full text-left px-3.5 py-2 hover:bg-teal-50 text-slate-700 font-medium"
                >
                  Donations Dataset (CSV)
                </button>
                <button
                  onClick={() => handleQuickExport('verifications', 'csv')}
                  className="w-full text-left px-3.5 py-2 hover:bg-teal-50 text-slate-700 font-medium"
                >
                  Verifications Log (CSV)
                </button>
                <button
                  onClick={() => handleQuickExport('handovers', 'csv')}
                  className="w-full text-left px-3.5 py-2 hover:bg-teal-50 text-slate-700 font-medium"
                >
                  Handovers Ledger (CSV)
                </button>
              </div>
            )}
          </div>

          {isCustom && (
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs">
              <Calendar className="w-3.5 h-3.5 text-text-muted" />
              <input
                type="date"
                value={customRange.from}
                onChange={(e) => setCustomRange((r) => ({ ...r, from: e.target.value }))}
                className="bg-transparent text-slate-700 outline-none"
              />
              <span className="text-text-muted">to</span>
              <input
                type="date"
                value={customRange.to}
                onChange={(e) => setCustomRange((r) => ({ ...r, to: e.target.value }))}
                className="bg-transparent text-slate-700 outline-none"
              />
            </div>
          )}

          <button
            onClick={() => loadAllAnalytics(true)}
            disabled={refreshing}
            className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-600 transition disabled:opacity-50"
            title="Refresh Analytics"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Donations */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Donations</span>
            <Package className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.donationsSubmitted)}
          </div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            {chg.donationsSubmitted >= 0 ? (
              <span className="text-emerald-700 font-semibold flex items-center">
                <TrendingUp className="w-3 h-3 mr-0.5" /> +{chg.donationsSubmitted}%
              </span>
            ) : (
              <span className="text-rose-600 font-semibold flex items-center">
                <TrendingDown className="w-3 h-3 mr-0.5" /> {chg.donationsSubmitted}%
              </span>
            )}
            <span className="text-text-muted text-xs">vs prev</span>
          </div>
        </div>

        {/* Pharmacist Approval */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Approval Rate</span>
            <CheckCircle2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">{curr.pharmacistApprovalRate}%</div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            <span className={chg.pharmacistApprovalRate >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
              {chg.pharmacistApprovalRate >= 0 ? `+${chg.pharmacistApprovalRate}%` : `${chg.pharmacistApprovalRate}%`}
            </span>
            <span className="text-text-muted text-xs">diff</span>
          </div>
        </div>

        {/* Completed Handovers */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Handovers</span>
            <Truck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.handoversCompleted)}
          </div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            <span className={chg.handoversCompleted >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
              {chg.handoversCompleted >= 0 ? `+${chg.handoversCompleted}%` : `${chg.handoversCompleted}%`}
            </span>
            <span className="text-text-muted text-xs">vs prev</span>
          </div>
        </div>

        {/* Wastage Prevented Units */}
        <div className="bg-white p-4 rounded-xl border border-neutral-900/8 shadow-soft ">
          <div className="flex items-center justify-between text-[#525252] mb-2">
            <span className="text-xs font-medium">Wastage prevented (units declared)</span>
            <CheckCircle2 className="w-4 h-4 text-[#0F766E]" strokeWidth={1.5} />
          </div>
          <div className="text-2xl font-medium text-[#0F766E] tabular-nums">
            {formatNumberIndian(curr.wastagePreventedUnits)}{' '}
            <span className="text-xs font-normal text-[#525252]">units</span>
          </div>
          <p className="text-xs text-text-muted mt-1">
            Confirmed physical receipt by verified clinics and NGOs
          </p>
        </div>
      </div>

      {/* Row: Interactive Time Series */}
      <div className="bg-white p-5 rounded-xl border border-neutral-900/8 shadow-soft">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="text-base font-medium text-[#171717]">Platform activity trends</h2>
            <p className="text-xs text-text-muted">Timeline grouped in Asia/Kolkata timezone</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-3 sm:flex w-full sm:w-auto bg-[#F4F4F5] p-1 rounded-lg text-xs font-medium">
              {[
                { id: 'donations', label: 'Donations' },
                { id: 'medicines', label: 'Medicines' },
                { id: 'verifications', label: 'Verifications' },
                { id: 'matches', label: 'Matches' },
                { id: 'handovers', label: 'Handovers' },
                { id: 'users', label: 'Users' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => handleMetricOrIntervalChange(m.id, tsInterval)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    tsMetric === m.id ? 'bg-white text-[#171717] shadow-soft' : 'text-[#525252] hover:text-[#171717]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex bg-[#F4F4F5] p-1 rounded-lg text-xs font-medium">
              {['day', 'week', 'month'].map((inv) => (
                <button
                  key={inv}
                  onClick={() => handleMetricOrIntervalChange(tsMetric, inv)}
                  className={`px-2 py-1 rounded-md capitalize transition-colors ${
                    tsInterval === inv ? 'bg-white text-[#171717] shadow-soft' : 'text-[#525252] hover:text-[#171717]'
                  }`}
                >
                  {inv}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {tsMetric === 'verifications' ? (
              <BarChart data={timeSeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFEFEF" vertical={false} />
                <XAxis dataKey="label" stroke="#737373" fontSize={11} />
                <YAxis stroke="#737373" fontSize={11} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', borderRadius: 10, border: '1px solid rgba(23,23,23,0.1)', fontSize: 12 }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="approved" name="Approved" fill="#16A34A" stackId="a" radius={[0, 0, 0, 0]} />
                <Bar dataKey="more_info_required" name="More info" fill="#D97706" stackId="a" radius={[0, 0, 0, 0]} />
                <Bar dataKey="rejected" name="Rejected" fill="#DC2626" stackId="a" radius={[4, 4, 0, 0]} />
              </BarChart>
            ) : (
              <AreaChart data={timeSeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorMetric" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F766E" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#0F766E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFEFEF" vertical={false} />
                <XAxis dataKey="label" stroke="#737373" fontSize={11} />
                <YAxis stroke="#737373" fontSize={11} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', borderRadius: 10, border: '1px solid rgba(23,23,23,0.1)', fontSize: 12 }}
                />
                <Area type="monotone" dataKey="value" stroke="#0F766E" strokeWidth={2} fillOpacity={1} fill="url(#colorMetric)" />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      <details className="rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-medium text-slate-900 focus-ring">More platform metrics</summary>
        <div className="mt-4 grid grid-cols-2 md:grid-cols-3 gap-3">
        {/* Medicines */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Medicines</span>
            <Pill className="w-4 h-4 text-primary-700" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.medicinesSubmitted)}
          </div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            {chg.medicinesSubmitted >= 0 ? (
              <span className="text-emerald-700 font-semibold flex items-center">
                <TrendingUp className="w-3 h-3 mr-0.5" /> +{chg.medicinesSubmitted}%
              </span>
            ) : (
              <span className="text-rose-600 font-semibold flex items-center">
                <TrendingDown className="w-3 h-3 mr-0.5" /> {chg.medicinesSubmitted}%
              </span>
            )}
            <span className="text-text-muted text-xs">vs prev</span>
          </div>
        </div>

        {/* Screening Pass Rate */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Screening Pass</span>
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-xl font-semibold text-slate-900">{curr.screeningPassRate}%</div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            <span className={chg.screeningPassRate >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
              {chg.screeningPassRate >= 0 ? `+${chg.screeningPassRate}%` : `${chg.screeningPassRate}%`}
            </span>
            <span className="text-text-muted text-xs">diff</span>
          </div>
        </div>

        {/* Matched */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Matched</span>
            <HeartHandshake className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.medicinesMatched)}
          </div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            <span className={chg.medicinesMatched >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
              {chg.medicinesMatched >= 0 ? `+${chg.medicinesMatched}%` : `${chg.medicinesMatched}%`}
            </span>
            <span className="text-text-muted text-xs">vs prev</span>
          </div>
        </div>

        {/* Verification Hours */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Avg Verification</span>
            <Clock className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">{curr.avgVerificationHours}h</div>
          <div className="text-xs text-text-muted mt-1">submit to decision</div>
        </div>

        {/* Active Donors */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Active Donors</span>
            <Users className="w-4 h-4 text-primary-700" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.activeDonors)}
          </div>
          <div className="text-xs text-text-muted mt-1">in period</div>
        </div>

        {/* Verified NGOs */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Verified NGOs</span>
            <Building2 className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.verifiedOrganizations)}
          </div>
          <div className="text-xs text-text-muted mt-1">total active</div>
        </div>

        </div>
      </details>


      {/* Row: Funnel & Rejections Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-neutral-900/8 shadow-soft flex flex-col justify-between">
          <div>
            <h2 className="text-base font-medium text-[#171717]">Medicine lifecycle funnel</h2>
            <p className="text-xs text-text-muted mb-5">Conversion from donation to physical handover</p>

            <div className="space-y-3">
              {funnel.map((step, idx) => (
                <div key={step.step} className="space-y-1">
                  <div className="flex justify-between text-xs font-medium text-[#525252]">
                    <span>{step.label}</span>
                    <span className="text-[#171717] tabular-nums">
                      {formatNumberIndian(step.count)} items ({step.overallConversion}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F4F4F5] rounded-full overflow-hidden flex">
                    <div
                      className="h-full bg-[#0F766E] rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ width: `${Math.max(step.overallConversion, 2)}%` }}
                    />
                  </div>
                  {idx > 0 && (
                    <div className="text-xs text-text-muted text-right tabular-nums">
                      {step.stepConversion}% from previous stage
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-900/8 text-xs text-text-muted">
            Drop-offs block non-compliant items from reaching clinics.
          </div>
        </div>

        {/* Rejection Reason Breakdown */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Safety & Rejection Analysis</h2>
              <p className="text-xs text-slate-500">Reasons categorized by clinical & physical verification gate</p>
            </div>

            <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-medium">
              {[
                { id: 'pharmacist', label: 'Pharmacist' },
                { id: 'autoScreening', label: 'Auto-Screen' },
                { id: 'receipt', label: 'Receipt' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setRejectionTab(t.id)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    rejectionTab === t.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {(rejections[rejectionTab] || []).length === 0 ? (
              <EmptyState title="No rejections recorded" description="Zero rejections detected for this verification gate." />
            ) : (
              (rejections[rejectionTab] || []).map((r, i) => (
                <div key={r.code || i} className="p-3 bg-slate-50 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-800">{r.label}</span>
                    <div className="text-xs text-text-muted font-mono mt-0.5">{r.code}</div>
                  </div>
                  <span className="px-2.5 py-1 bg-red-100 text-red-800 font-semibold rounded-full">
                    {r.count}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Row: Expiry Distribution & Top Medicines */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Expiry Risk Distribution */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-1">Active Medicine Shelf-Life Health</h2>
          <p className="text-xs text-slate-500 mb-4">Distribution by urgency threshold and 12-month expiry forecast</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
            {expiryData &&
              Object.entries(expiryData.distribution).map(([pKey, count]) => (
                <div
                  key={pKey}
                  className="p-2.5 rounded-xl border border-slate-100 flex flex-col items-center text-center"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full mb-1"
                    style={{ backgroundColor: PRIORITY_COLORS[pKey] || '#94a3b8' }}
                  />
                  <span className="text-xs font-medium text-slate-600 capitalize">{pKey}</span>
                  <span className="text-base font-semibold text-slate-900">{formatNumberIndian(count)}</span>
                </div>
              ))}
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={expiryData?.timeline || []} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} />
                <YAxis stroke="#94a3b8" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderRadius: 10, fontSize: 11 }} />
                <Bar dataKey="count" name="Expiring Items" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Donated vs Requested Medicines */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-1">Most Donated vs Most Requested</h2>
          <p className="text-xs text-slate-500 mb-4">Top medicine demands and supply patterns across listings</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <h3 className="text-xs font-semibold text-teal-700  mb-2">Top Donated</h3>
              <div className="space-y-2">
                {topMedicines.mostDonated.slice(0, 5).map((m, i) => (
                  <div key={i} className="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-lg">
                    <span className="font-medium text-slate-800 truncate pr-2">{m.name}</span>
                    <span className="font-semibold text-slate-600 shrink-0">{formatNumberIndian(m.donationsCount)} units</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-sky-700  mb-2">Top NGO Requirements</h3>
              <div className="space-y-2">
                {topMedicines.mostRequested.slice(0, 5).map((r, i) => (
                  <div key={i} className="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-lg">
                    <span className="font-medium text-slate-800 truncate pr-2">{r.name}</span>
                    <span className="font-semibold text-slate-600 shrink-0">{formatNumberIndian(r.totalNeeded)} req</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row: Performance Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Verified NGO Performance */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-1">Verified Organizations Activity</h2>
          <p className="text-xs text-slate-500 mb-4">Claim turnaround, acceptance rate, and items received</p>

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable table">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">Organization</th>
                  <th className="py-2.5 px-3">City</th>
                  <th className="py-2.5 px-3">Claims</th>
                  <th className="py-2.5 px-3">Acceptance</th>
                  <th className="py-2.5 px-3">Avg Response</th>
                  <th className="py-2.5 px-3">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {organizations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-4 text-text-muted">
                      No verified organizations in this period
                    </td>
                  </tr>
                ) : (
                  organizations.map((org) => (
                    <tr key={org.organizationId} className="hover:bg-slate-50/60 transition">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{org.name}</td>
                      <td className="py-2.5 px-3 text-slate-500">{org.city}</td>
                      <td className="py-2.5 px-3 text-slate-700">{org.claimsReceived}</td>
                      <td className="py-2.5 px-3 font-medium text-emerald-700">{org.acceptanceRate}%</td>
                      <td className="py-2.5 px-3 text-slate-500">{org.avgResponseHours}h</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{formatNumberIndian(org.itemsReceived)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pharmacist Verification Performance (Privacy Compliant) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-1">Pharmacist Verification Activity</h2>
          <p className="text-xs text-slate-500 mb-4">First name and pharmacy only (Zero personal contact PII)</p>

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable table">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">Pharmacist</th>
                  <th className="py-2.5 px-3">Pharmacy</th>
                  <th className="py-2.5 px-3">Decisions</th>
                  <th className="py-2.5 px-3">Approved</th>
                  <th className="py-2.5 px-3">More Info</th>
                  <th className="py-2.5 px-3">Approval Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pharmacists.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-4 text-text-muted">
                      No pharmacist verifications in this period
                    </td>
                  </tr>
                ) : (
                  pharmacists.map((ph) => (
                    <tr key={ph.pharmacistId} className="hover:bg-slate-50/60 transition">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{ph.firstName}</td>
                      <td className="py-2.5 px-3 text-slate-500 truncate max-w-[120px]">{ph.pharmacyName}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{ph.decisions}</td>
                      <td className="py-2.5 px-3 text-emerald-700 font-medium">{ph.approvedCount}</td>
                      <td className="py-2.5 px-3 text-amber-600 font-medium">{ph.moreInfoCount}</td>
                      <td className="py-2.5 px-3 font-semibold text-indigo-600">{ph.approvalRate}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row: Geographic Activity & Platform Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Geographic Distribution Map + City Card */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm lg:col-span-1 flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 mb-1 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-sky-600" />
              <span>Geographic Coverage</span>
            </h2>
            <p className="text-xs text-slate-500">Privacy-rounded clusters (2 decimal places)</p>
          </div>

          <DensitySwitch
            points={geoData.mapPoints || []}
            height="h-52"
            ariaLabel="Privacy-rounded regional donation density map"
          />

          <div className="space-y-2">
            {(geoData.donationCities || []).length === 0 ? (
              <EmptyState title="No donations yet" description="City activity will appear as donations are listed." />
            ) : (
              (geoData.donationCities || []).slice(0, 5).map((c, idx) => (
                <div key={idx} className="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-lg">
                  <span className="font-semibold text-slate-800">{c.city}</span>
                  <span className="font-semibold text-sky-700">{formatNumberIndian(c.count)} donations</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* System Health Card */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900 mb-1 flex items-center gap-2">
            <Server className="w-4 h-4 text-emerald-700" />
            <span>Platform Infrastructure & Security Health</span>
          </h2>
          <p className="text-xs text-slate-500 mb-4">Live collection volumes, cron jobs, and authentication defense</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">Total Users</span>
              <div className="text-lg font-semibold text-slate-900">
                {formatNumberIndian(systemHealth?.collections?.users || 0)}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">Transfers Tracked</span>
              <div className="text-lg font-semibold text-slate-900">
                {formatNumberIndian(systemHealth?.collections?.transfers || 0)}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">Custody Hashes</span>
              <div className="text-lg font-semibold text-slate-900">
                {formatNumberIndian(systemHealth?.collections?.custodyEvents || 0)}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">Unread Notifications</span>
              <div className="text-lg font-semibold text-amber-600">
                {formatNumberIndian(systemHealth?.unreadNotificationsTotal || 0)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 border border-slate-100 rounded-xl">
              <span className="font-semibold text-slate-700 block mb-1">Last Automated Expiry Job</span>
              {systemHealth?.lastExpiryJob ? (
                <div className="space-y-0.5 text-slate-600">
                  <div>
                    Status:{' '}
                    <span className="font-semibold text-emerald-700 uppercase">
                      {systemHealth.lastExpiryJob.status}
                    </span>
                  </div>
                  <div>Started: {formatDateIST(systemHealth.lastExpiryJob.startedAt)}</div>
                  <div>Duration: {systemHealth.lastExpiryJob.durationMs}ms</div>
                  <div>
                    Newly Expired: {systemHealth.lastExpiryJob.stats?.newlyExpired || 0} items
                  </div>
                </div>
              ) : (
                <span className="text-text-muted">No job runs recorded yet</span>
              )}
            </div>

            <div className="p-3 border border-slate-100 rounded-xl">
              <span className="font-semibold text-slate-700 block mb-1">Security Defense (24h)</span>
              <div className="space-y-0.5 text-slate-600">
                <div>Audit Logs Logged: {formatNumberIndian(systemHealth?.security?.auditEntriesLast24h || 0)}</div>
                <div>Failed Logins (24h): {formatNumberIndian(systemHealth?.security?.failedLoginsLast24h || 0)}</div>
                <div>Suspended Accounts: {formatNumberIndian(systemHealth?.security?.suspendedUsers || 0)}</div>
                <div>Blocked Accounts: {formatNumberIndian(systemHealth?.security?.blockedUsers || 0)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compliance Disclaimer */}
      <div className="p-4 bg-slate-100/70 border border-slate-200/60 rounded-xl text-center text-xs text-slate-500 leading-relaxed">
        {overview?.complianceNote}
      </div>
    </div>
  );
}
