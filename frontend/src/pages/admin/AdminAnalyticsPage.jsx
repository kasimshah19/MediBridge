import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DensitySwitch from '../../components/maps/DensitySwitch';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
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
  MapPin,
  Download,
  ChevronDown,
} from 'lucide-react';
import analyticsApi from '../../api/analytics.api';
import * as adminApi from '../../api/admin.api';
import helpApi from '../../api/help.api';
import reportApi from '../../api/report.api';
import StorageHealthCard from '../../components/admin/StorageHealthCard';
import usePageMeta from '../../hooks/usePageMeta';
import usePublicConfig, { useFeatureEnabled } from '../../hooks/usePublicConfig';
import toast from 'react-hot-toast';
import { formatNumberIndian, formatDateIST } from '../../utils/format';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import { getApiErrorMessage } from '../../utils/apiError';

const PRESETS = [
  { id: '7d', days: 7 },
  { id: '30d', days: 30 },
  { id: '90d', days: 90 },
  { id: 'year', days: 'ytd' },
];

const PRIORITY_COLORS = {
  critical: '#DC2626',
  high: '#D97706',
  medium: '#0F766E',
  normal: '#16A34A',
};

const toFiniteNumber = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

const formatSignedPercent = (value) => {
  const num = toFiniteNumber(value);
  return num >= 0 ? `+${num}%` : `${num}%`;
};

export default function AdminAnalyticsPage() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:analytics.pageTitle'), noIndex: true });
  const { config } = usePublicConfig();
  const matchRankingEnabled = config?.features?.matchRanking !== false;
  const { enabled: categoriesEnabled } = useFeatureEnabled('categories');
  const { enabled: helpAssistantEnabled } = useFeatureEnabled('helpAssistant');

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
  const [systemStorage, setSystemStorage] = useState(null);
  const [categoryAnalytics, setCategoryAnalytics] = useState(null);
  const [helpStats, setHelpStats] = useState(null);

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
      toast.success(t('admin:analytics.toasts.downloaded', { type, format: format.toUpperCase() }));
    } catch {
      toast.error(t('admin:analytics.toasts.exportFailed'));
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
        categoriesRes,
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
        categoriesEnabled && typeof analyticsApi.getCategories === 'function'
          ? analyticsApi.getCategories(queryParams).catch(() => null)
          : Promise.resolve(null),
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
      setCategoryAnalytics(categoriesRes?.data || null);
    } catch (err) {
      console.error('Failed to load analytics:', err);
      setError(getApiErrorMessage(err, t('admin:analytics.toasts.loadFailed')));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAllAnalytics();
  }, [queryParams, categoriesEnabled]);

  useEffect(() => {
    if (
      !Object.keys(adminApi || {}).includes('getAdminSystemStorage') ||
      typeof adminApi.getAdminSystemStorage !== 'function'
    ) {
      return undefined;
    }
    let active = true;
    adminApi
      .getAdminSystemStorage()
      .then((res) => {
        if (active) setSystemStorage(res?.data || null);
      })
      .catch(() => {
        if (active) setSystemStorage(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!helpAssistantEnabled || typeof helpApi.getAdminHelpStats !== 'function') {
      setHelpStats(null);
      return undefined;
    }
    let active = true;
    helpApi
      .getAdminHelpStats({ days: 30 })
      .then((res) => {
        if (active) setHelpStats(res?.data || null);
      })
      .catch(() => {
        if (active) setHelpStats(null);
      });
    return () => {
      active = false;
    };
  }, [helpAssistantEnabled]);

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
            <span>{t('admin:analytics.title')}</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {t('admin:analytics.subtitle')}
          </p>
        </div>

      </div>
      {i18n.language !== 'en' && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          {t('common:banners.receiptEnglishNote')}
        </div>
      )}
      <div className="bg-white rounded-xl border border-slate-200 p-3 md:p-4 md:sticky md:top-16 z-30">
        <div className="flex items-center gap-2 md:hidden">
          <label htmlFor="analytics-range" className="sr-only">{t('admin:analytics.dateRangeLabel')}</label>
          <select id="analytics-range" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-sm" value={isCustom ? 'custom' : selectedPreset} onChange={event => {
            if (event.target.value === 'custom') { setIsCustom(true); setControlsOpen(true); }
            else { setIsCustom(false); setSelectedPreset(event.target.value === 'ytd' ? 'ytd' : Number(event.target.value)); }
          }}>
            {PRESETS.map(p => <option key={p.id} value={p.days}>{t(`admin:analytics.presets.${p.id}`)}</option>)}
            <option value="custom">{t('admin:analytics.presets.customDates')}</option>
          </select>
          <button type="button" className="h-9 rounded-lg border border-slate-300 px-3 text-xs focus-ring" aria-expanded={controlsOpen} aria-controls="analytics-controls" onClick={() => setControlsOpen(open => !open)}>{controlsOpen ? t('admin:analytics.hideControls') : t('admin:analytics.moreControls')}</button>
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
                {t(`admin:analytics.presets.${p.id}`)}
              </button>
            ))}
            <button
              onClick={() => setIsCustom(true)}
              className={`px-3 py-1.5 rounded-lg transition ${
                isCustom ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('admin:analytics.presets.custom')}
            </button>
          </div>

          <select
            aria-label={t('admin:analytics.intervalAria')}
            value={tsInterval}
            onChange={(e) => handleMetricOrIntervalChange(tsMetric, e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-xl bg-white text-xs font-medium text-slate-700 outline-none focus:border-teal-500"
          >
            <option value="day">{t('admin:analytics.intervals.day')}</option>
            <option value="week">{t('admin:analytics.intervals.week')}</option>
            <option value="month">{t('admin:analytics.intervals.month')}</option>
          </select>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-xl bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
            >
              <Download className="w-3.5 h-3.5 text-primary-700" />
              <span>{t('admin:analytics.exportButton')}</span>
              <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
            </button>
            {exportOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-xs">
                <button
                  onClick={() => handleQuickExport('platform-summary', 'pdf')}
                  className="w-full text-left px-3.5 py-2 hover:bg-teal-50 text-slate-700 font-medium"
                >
                  {t('admin:analytics.exportMenu.summaryPdf')}
                </button>
                <button
                  onClick={() => handleQuickExport('donations', 'csv')}
                  className="w-full text-left px-3.5 py-2 hover:bg-teal-50 text-slate-700 font-medium"
                >
                  {t('admin:analytics.exportMenu.donationsCsv')}
                </button>
                <button
                  onClick={() => handleQuickExport('verifications', 'csv')}
                  className="w-full text-left px-3.5 py-2 hover:bg-teal-50 text-slate-700 font-medium"
                >
                  {t('admin:analytics.exportMenu.verificationsCsv')}
                </button>
                <button
                  onClick={() => handleQuickExport('handovers', 'csv')}
                  className="w-full text-left px-3.5 py-2 hover:bg-teal-50 text-slate-700 font-medium"
                >
                  {t('admin:analytics.exportMenu.handoversCsv')}
                </button>
              </div>
            )}
          </div>

          {isCustom && (
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs">
              <Calendar className="w-3.5 h-3.5 text-text-muted" />
              <input
                type="date"
                aria-label={t('admin:reports.dateRange.fromAria')}
                value={customRange.from}
                onChange={(e) => setCustomRange((r) => ({ ...r, from: e.target.value }))}
                className="bg-transparent text-slate-700 outline-none"
              />
              <span className="text-text-muted">{t('admin:analytics.toSeparator')}</span>
              <input
                type="date"
                aria-label={t('admin:reports.dateRange.toAria')}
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
            title={t('admin:analytics.refreshTitle')}
            aria-label={t('admin:analytics.refreshTitle')}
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
            <span className="text-xs font-medium">{t('admin:analytics.kpis.donations')}</span>
            <Package className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.donationsSubmitted)}
          </div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            {toFiniteNumber(chg.donationsSubmitted) >= 0 ? (
              <span className="text-emerald-700 font-semibold flex items-center">
                <TrendingUp className="w-3 h-3 mr-0.5" /> {formatSignedPercent(chg.donationsSubmitted)}
              </span>
            ) : (
              <span className="text-rose-600 font-semibold flex items-center">
                <TrendingDown className="w-3 h-3 mr-0.5" /> {formatSignedPercent(chg.donationsSubmitted)}
              </span>
            )}
            <span className="text-text-muted text-xs">{t('admin:analytics.kpis.vsPrev')}</span>
          </div>
        </div>

        {/* Pharmacist Approval */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.approvalRate')}</span>
            <CheckCircle2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">{toFiniteNumber(curr.pharmacistApprovalRate)}%</div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            <span className={toFiniteNumber(chg.pharmacistApprovalRate) >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
              {formatSignedPercent(chg.pharmacistApprovalRate)}
            </span>
            <span className="text-text-muted text-xs">{t('admin:analytics.kpis.diff')}</span>
          </div>
        </div>

        {/* Completed Handovers */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.handovers')}</span>
            <Truck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.handoversCompleted)}
          </div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            <span className={toFiniteNumber(chg.handoversCompleted) >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
              {formatSignedPercent(chg.handoversCompleted)}
            </span>
            <span className="text-text-muted text-xs">{t('admin:analytics.kpis.vsPrev')}</span>
          </div>
        </div>

        {/* Wastage Prevented Units */}
        <div className="bg-white p-4 rounded-xl border border-neutral-900/8 shadow-soft ">
          <div className="flex items-center justify-between text-[#525252] mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.wastagePrevented')}</span>
            <CheckCircle2 className="w-4 h-4 text-[#0F766E]" strokeWidth={1.5} />
          </div>
          <div className="text-2xl font-medium text-[#0F766E] tabular-nums">
            {formatNumberIndian(curr.wastagePreventedUnits)}{' '}
            <span className="text-xs font-normal text-[#525252]">{t('admin:analytics.kpis.units')}</span>
          </div>
          <p className="text-xs text-text-muted mt-1">
            {t('admin:analytics.kpis.wastageSub')}
          </p>
        </div>
      </div>

      {/* Row: Interactive Time Series */}
      <div className="bg-white p-5 rounded-xl border border-neutral-900/8 shadow-soft">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="text-base font-medium text-[#171717]">{t('admin:analytics.trends.title')}</h2>
            <p className="text-xs text-text-muted">{t('admin:analytics.trends.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-3 sm:flex w-full sm:w-auto bg-[#F4F4F5] p-1 rounded-lg text-xs font-medium">
              {['donations', 'medicines', 'verifications', 'matches', 'handovers', 'users'].map((metricId) => (
                <button
                  key={metricId}
                  onClick={() => handleMetricOrIntervalChange(metricId, tsInterval)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    tsMetric === metricId ? 'bg-white text-[#171717] shadow-soft' : 'text-[#525252] hover:text-[#171717]'
                  }`}
                >
                  {t(`admin:analytics.trends.metrics.${metricId}`)}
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
                  {t(`admin:analytics.intervals.${inv}`)}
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
                <Bar dataKey="approved" name={t('admin:analytics.trends.legendApproved')} fill="#16A34A" stackId="a" radius={[0, 0, 0, 0]} />
                <Bar dataKey="more_info_required" name={t('admin:analytics.trends.legendMoreInfo')} fill="#D97706" stackId="a" radius={[0, 0, 0, 0]} />
                <Bar dataKey="rejected" name={t('admin:analytics.trends.legendRejected')} fill="#DC2626" stackId="a" radius={[4, 4, 0, 0]} />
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
        <summary className="cursor-pointer text-sm font-medium text-slate-900 focus-ring">{t('admin:analytics.kpis.moreMetrics')}</summary>
        <div className="mt-4 grid grid-cols-2 md:grid-cols-3 gap-3">
        {/* Medicines */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.medicines')}</span>
            <Pill className="w-4 h-4 text-primary-700" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.medicinesSubmitted)}
          </div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            {toFiniteNumber(chg.medicinesSubmitted) >= 0 ? (
              <span className="text-emerald-700 font-semibold flex items-center">
                <TrendingUp className="w-3 h-3 mr-0.5" /> {formatSignedPercent(chg.medicinesSubmitted)}
              </span>
            ) : (
              <span className="text-rose-600 font-semibold flex items-center">
                <TrendingDown className="w-3 h-3 mr-0.5" /> {formatSignedPercent(chg.medicinesSubmitted)}
              </span>
            )}
            <span className="text-text-muted text-xs">{t('admin:analytics.kpis.vsPrev')}</span>
          </div>
        </div>

        {/* Screening Pass Rate */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.screeningPass')}</span>
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-xl font-semibold text-slate-900">{toFiniteNumber(curr.screeningPassRate)}%</div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            <span className={toFiniteNumber(chg.screeningPassRate) >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
              {formatSignedPercent(chg.screeningPassRate)}
            </span>
            <span className="text-text-muted text-xs">{t('admin:analytics.kpis.diff')}</span>
          </div>
        </div>

        {/* Matched */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.matched')}</span>
            <HeartHandshake className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.medicinesMatched)}
          </div>
          <div className="flex items-center gap-1 mt-1 text-xs">
            <span className={toFiniteNumber(chg.medicinesMatched) >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
              {formatSignedPercent(chg.medicinesMatched)}
            </span>
            <span className="text-text-muted text-xs">{t('admin:analytics.kpis.vsPrev')}</span>
          </div>
        </div>

        {/* Verification Hours */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.avgVerification')}</span>
            <Clock className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-xl font-semibold text-slate-900">{t('admin:analytics.kpis.hoursValue', { hours: toFiniteNumber(curr.avgVerificationHours) })}</div>
          <div className="text-xs text-text-muted mt-1">{t('admin:analytics.kpis.submitToDecision')}</div>
        </div>

        {/* Active Donors */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.activeDonors')}</span>
            <Users className="w-4 h-4 text-primary-700" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.activeDonors)}
          </div>
          <div className="text-xs text-text-muted mt-1">{t('admin:analytics.kpis.inPeriod')}</div>
        </div>

        {/* Verified NGOs */}
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">{t('admin:analytics.kpis.verifiedNgos')}</span>
            <Building2 className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-xl font-semibold text-slate-900">
            {formatNumberIndian(curr.verifiedOrganizations)}
          </div>
          <div className="text-xs text-text-muted mt-1">{t('admin:analytics.kpis.totalActive')}</div>
        </div>

        </div>
      </details>


      {/* Row: Funnel & Rejections Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-neutral-900/8 shadow-soft flex flex-col justify-between">
          <div>
            <h2 className="text-base font-medium text-[#171717]">{t('admin:analytics.funnel.title')}</h2>
            <p className="text-xs text-text-muted mb-5">{t('admin:analytics.funnel.subtitle')}</p>

            <div className="space-y-3">
              {funnel.map((step, idx) => (
                <div key={step.step} className="space-y-1">
                  <div className="flex justify-between text-xs font-medium text-[#525252]">
                    <span>{step.label}</span>
                    <span className="text-[#171717] tabular-nums">
                      {t('admin:analytics.funnel.itemsLine', {
                        count: formatNumberIndian(step.count),
                        pct: step.overallConversion,
                      })}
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
                      {t('admin:analytics.funnel.stepConversion', { pct: step.stepConversion })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-neutral-900/8 text-xs text-text-muted">
            {t('admin:analytics.funnel.note')}
          </div>
        </div>

        {/* Rejection Reason Breakdown */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{t('admin:analytics.rejections.title')}</h2>
              <p className="text-xs text-slate-500">{t('admin:analytics.rejections.subtitle')}</p>
            </div>

            <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-medium">
              {['pharmacist', 'autoScreening', 'receipt'].map((tabId) => (
                <button
                  key={tabId}
                  onClick={() => setRejectionTab(tabId)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    rejectionTab === tabId
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t(`admin:analytics.rejections.tabs.${tabId}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {(rejections[rejectionTab] || []).length === 0 ? (
              <EmptyState title={t('admin:analytics.rejections.emptyTitle')} description={t('admin:analytics.rejections.emptyDescription')} />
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
          <h2 className="text-base font-semibold text-slate-900 mb-1">{t('admin:analytics.expiry.title')}</h2>
          <p className="text-xs text-slate-500 mb-4">{t('admin:analytics.expiry.subtitle')}</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
            {expiryData?.distribution &&
              Object.entries(expiryData.distribution).map(([pKey, count]) => (
                <div
                  key={pKey}
                  className="p-2.5 rounded-xl border border-slate-100 flex flex-col items-center text-center"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full mb-1"
                    style={{ backgroundColor: PRIORITY_COLORS[pKey] || '#94a3b8' }}
                  />
                  <span className="text-xs font-medium text-slate-600 capitalize">{t(`common:priorities.${pKey}`, { defaultValue: pKey })}</span>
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
                <Bar dataKey="count" name={t('admin:analytics.expiry.expiringItemsSeries')} fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Donated vs Requested Medicines */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-1">{t('admin:analytics.topMedicines.title')}</h2>
          <p className="text-xs text-slate-500 mb-4">{t('admin:analytics.topMedicines.subtitle')}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <h3 className="text-xs font-semibold text-teal-700  mb-2">{t('admin:analytics.topMedicines.topDonated')}</h3>
              <div className="space-y-2">
                {(topMedicines?.mostDonated || []).slice(0, 5).map((m, i) => (
                  <div key={i} className="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-lg">
                    <span className="font-medium text-slate-800 truncate pr-2">{m.name}</span>
                    <span className="font-semibold text-slate-600 shrink-0">
                      {t('admin:analytics.topMedicines.unitsCount', { count: formatNumberIndian(m.donationsCount) })}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-sky-700  mb-2">{t('admin:analytics.topMedicines.topNgoReqs')}</h3>
              <div className="space-y-2">
                {(topMedicines?.mostRequested || []).slice(0, 5).map((r, i) => (
                  <div key={i} className="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-lg">
                    <span className="font-medium text-slate-800 truncate pr-2">{r.name}</span>
                    <span className="font-semibold text-slate-600 shrink-0">
                      {t('admin:analytics.topMedicines.reqCount', { count: formatNumberIndian(r.totalNeeded) })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Donations by Therapeutic Category (Counts only; < 3 suppressed) */}
      {categoriesEnabled && (
        <div
          data-testid="admin-category-analytics"
          className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {t('admin:analytics.categories.title')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('admin:analytics.categories.subtitle', {
                minCell: categoryAnalytics?.minCellThreshold || 3,
              })}
            </p>
          </div>

          {(!categoryAnalytics?.categories || categoryAnalytics.categories.length === 0) &&
          !categoryAnalytics?.uncategorizedCount ? (
            <p className="text-xs text-slate-500">{t('admin:analytics.categories.empty')}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(categoryAnalytics?.categories || []).map((row) => (
                <div
                  key={row.category}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-semibold text-slate-800 truncate">
                    {t(`common:categories.${row.category}`, { defaultValue: row.category })}
                  </span>
                  <div className="text-right shrink-0">
                    <span className="font-semibold text-primary-700 block">
                      {t('admin:analytics.categories.itemsCount', {
                        count: formatNumberIndian(row.count),
                      })}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {t('admin:analytics.categories.unitsQty', {
                        qty: formatNumberIndian(row.totalQuantity || 0),
                      })}
                    </span>
                  </div>
                </div>
              ))}
              {Number(categoryAnalytics?.uncategorizedCount) >= 3 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-600">
                    {t('admin:analytics.categories.uncategorizedRow')}
                  </span>
                  <span className="font-semibold text-slate-700 shrink-0">
                    {t('admin:analytics.categories.itemsCount', {
                      count: formatNumberIndian(categoryAnalytics.uncategorizedCount),
                    })}
                  </span>
                </div>
              )}
            </div>
          )}

          {(Number(categoryAnalytics?.suppressedCategoriesCount) > 0 ||
            categoryAnalytics?.uncategorizedSuppressed) && (
            <p
              data-testid="admin-category-suppressed-note"
              className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5"
            >
              {t('admin:analytics.categories.suppressedNote', {
                count: categoryAnalytics?.suppressedCategoriesCount || 0,
                items: categoryAnalytics?.suppressedItemsCount || 0,
                minCell: categoryAnalytics?.minCellThreshold || 3,
              })}
            </p>
          )}
        </div>
      )}

      {/* Rule-Based Help Assistant Counts (no message text stored) */}
      {helpAssistantEnabled && helpStats && (
        <div
          data-testid="admin-help-stats"
          className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {t('admin:analytics.helpStats.title')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('admin:analytics.helpStats.subtitle', { days: helpStats.windowDays || 30 })}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 font-semibold">
                {t('admin:analytics.helpStats.totalAsks', { count: formatNumberIndian(helpStats.totalAsks || 0) })}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200 font-semibold">
                {t('admin:analytics.helpStats.unanswered', { count: formatNumberIndian(helpStats.unansweredCount || 0) })}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                {helpStats.helpfulRatioPct !== null && helpStats.helpfulRatioPct !== undefined
                  ? t('admin:analytics.helpStats.helpfulRatio', { pct: helpStats.helpfulRatioPct })
                  : t('admin:analytics.helpStats.noVotesYet')}
              </span>
            </div>
          </div>

          {Array.isArray(helpStats.topIntents) && helpStats.topIntents.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {helpStats.topIntents.slice(0, 6).map((item) => (
                <div
                  key={item.intentId}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-mono text-slate-800 truncate">{item.intentId}</span>
                  <span className="font-semibold text-primary-700 shrink-0">
                    {formatNumberIndian(item.askCount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Row: Performance Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Verified NGO Performance */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-1">{t('admin:analytics.orgs.title')}</h2>
          <p className="text-xs text-slate-500 mb-4">{t('admin:analytics.orgs.subtitle')}</p>

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('admin:analytics.orgs.regionAria')}>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">{t('admin:analytics.orgs.colOrg')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.orgs.colCity')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.orgs.colClaims')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.orgs.colAcceptance')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.orgs.colAvgResponse')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.orgs.colReceived')}</th>
                  {matchRankingEnabled && (
                    <>
                      <th className="py-2.5 px-3">{t('admin:analytics.orgs.colBehaviorScore')}</th>
                      <th className="py-2.5 px-3">{t('admin:analytics.orgs.colCompletion180d')}</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {organizations.length === 0 ? (
                  <tr>
                    <td colSpan={matchRankingEnabled ? 8 : 6} className="text-center py-4 text-text-muted">
                      {t('admin:analytics.orgs.empty')}
                    </td>
                  </tr>
                ) : (
                  organizations.map((org) => (
                    <tr key={org.organizationId} className="hover:bg-slate-50/60 transition">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{org.name}</td>
                      <td className="py-2.5 px-3 text-slate-500">{org.city}</td>
                      <td className="py-2.5 px-3 text-slate-700">{org.claimsReceived}</td>
                      <td className="py-2.5 px-3 font-medium text-emerald-700">{org.acceptanceRate}%</td>
                      <td className="py-2.5 px-3 text-slate-500">{t('admin:analytics.kpis.hoursValue', { hours: org.avgResponseHours })}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{formatNumberIndian(org.itemsReceived)}</td>
                      {matchRankingEnabled && (
                        <>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {org.behaviorStats ? (
                              <span>
                                {org.behaviorStats.responsivenessPoints}/{org.behaviorStats.maxResponsivenessPoints}{' '}
                                <span className="text-[10px] text-slate-500">
                                  {org.behaviorStats.isNeutralSample
                                    ? t('admin:analytics.orgs.neutralTag')
                                    : t('admin:analytics.orgs.medianTag', {
                                        hours: org.behaviorStats.medianResponseHours ?? '—',
                                      })}
                                </span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {org.behaviorStats?.handoverCompletionRate !== null &&
                            org.behaviorStats?.handoverCompletionRate !== undefined
                              ? `${org.behaviorStats.handoverCompletionRate}%`
                              : '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pharmacist Verification Performance (Privacy Compliant) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-1">{t('admin:analytics.pharmacists.title')}</h2>
          <p className="text-xs text-slate-500 mb-4">{t('admin:analytics.pharmacists.subtitle')}</p>

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('admin:analytics.pharmacists.regionAria')}>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">{t('admin:analytics.pharmacists.colPharmacist')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.pharmacists.colPharmacy')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.pharmacists.colDecisions')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.pharmacists.colApproved')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.pharmacists.colMoreInfo')}</th>
                  <th className="py-2.5 px-3">{t('admin:analytics.pharmacists.colApprovalRate')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pharmacists.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-4 text-text-muted">
                      {t('admin:analytics.pharmacists.empty')}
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
              <span>{t('admin:analytics.geo.title')}</span>
            </h2>
            <p className="text-xs text-slate-500">{t('admin:analytics.geo.subtitle')}</p>
          </div>

          <DensitySwitch
            points={geoData.mapPoints || []}
            height="h-52"
            ariaLabel={t('admin:analytics.geo.mapAria')}
          />

          <div className="space-y-2">
            {(geoData.donationCities || []).length === 0 ? (
              <EmptyState title={t('admin:analytics.geo.emptyTitle')} description={t('admin:analytics.geo.emptyDescription')} />
            ) : (
              (geoData.donationCities || []).slice(0, 5).map((c, idx) => (
                <div key={idx} className="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-lg">
                  <span className="font-semibold text-slate-800">{c.city}</span>
                  <span className="font-semibold text-sky-700">
                    {t('admin:analytics.geo.donationsCount', { count: formatNumberIndian(c.count) })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* System Health Card */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900 mb-1 flex items-center gap-2">
            <Server className="w-4 h-4 text-emerald-700" />
            <span>{t('admin:analytics.system.title')}</span>
          </h2>
          <p className="text-xs text-slate-500 mb-4">{t('admin:analytics.system.subtitle')}</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">{t('admin:analytics.system.totalUsers')}</span>
              <div className="text-lg font-semibold text-slate-900">
                {formatNumberIndian(systemHealth?.collections?.users || 0)}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">{t('admin:analytics.system.transfersTracked')}</span>
              <div className="text-lg font-semibold text-slate-900">
                {formatNumberIndian(systemHealth?.collections?.transfers || 0)}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">{t('admin:analytics.system.custodyHashes')}</span>
              <div className="text-lg font-semibold text-slate-900">
                {formatNumberIndian(systemHealth?.collections?.custodyEvents || 0)}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">{t('admin:analytics.system.unreadNotifications')}</span>
              <div className="text-lg font-semibold text-amber-600">
                {formatNumberIndian(systemHealth?.unreadNotificationsTotal || 0)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 border border-slate-100 rounded-xl">
              <span className="font-semibold text-slate-700 block mb-1">{t('admin:analytics.system.lastExpiryJob')}</span>
              {systemHealth?.lastExpiryJob ? (
                <div className="space-y-0.5 text-slate-600">
                  <div>
                    {t('admin:analytics.system.statusLabel')}{' '}
                    <span className="font-semibold text-emerald-700 uppercase">
                      {t(`common:statuses.${systemHealth.lastExpiryJob.status}`, { defaultValue: systemHealth.lastExpiryJob.status })}
                    </span>
                  </div>
                  <div>{t('admin:analytics.system.startedLabel', { date: formatDateIST(systemHealth.lastExpiryJob.startedAt) })}</div>
                  <div>{t('admin:analytics.system.durationLabel', { ms: systemHealth.lastExpiryJob.durationMs })}</div>
                  <div>
                    {t('admin:analytics.system.newlyExpiredLabel', { count: systemHealth.lastExpiryJob.stats?.newlyExpired || 0 })}
                  </div>
                </div>
              ) : (
                <span className="text-text-muted">{t('admin:analytics.system.noJobRuns')}</span>
              )}
            </div>

            <div className="p-3 border border-slate-100 rounded-xl">
              <span className="font-semibold text-slate-700 block mb-1">{t('admin:analytics.system.securityDefense')}</span>
              <div className="space-y-0.5 text-slate-600">
                <div>{t('admin:analytics.system.auditLogsLogged', { count: formatNumberIndian(systemHealth?.security?.auditEntriesLast24h || 0) })}</div>
                <div>{t('admin:analytics.system.failedLogins', { count: formatNumberIndian(systemHealth?.security?.failedLoginsLast24h || 0) })}</div>
                <div>{t('admin:analytics.system.suspendedAccounts', { count: formatNumberIndian(systemHealth?.security?.suspendedUsers || 0) })}</div>
                <div>{t('admin:analytics.system.blockedAccounts', { count: formatNumberIndian(systemHealth?.security?.blockedUsers || 0) })}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {systemStorage && (
        <StorageHealthCard storage={systemStorage} />
      )}

      {/* Compliance Disclaimer */}
      <div className="p-4 bg-slate-100/70 border border-slate-200/60 rounded-xl text-center text-xs text-slate-500 leading-relaxed">
        {overview?.complianceNote}
      </div>
    </div>
  );
}
