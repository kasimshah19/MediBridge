import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Calendar,
  Search,
  ArrowUpDown,
  Play,
  Clock,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  RefreshCw,
  BarChart2,
  CheckCircle2,
  AlertCircle,
  Activity,
  Zap,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import toast from 'react-hot-toast';
import { getExpirySummary, getExpiryItems, getExpiryTimeline } from '../../api/expiry.api.js';
import { getAdminExpiryJobs, runAdminExpiryCheck } from '../../api/admin.api.js';
import { getAdminRoutingWorklist } from '../../api/routing.api.js';
import usePublicConfig from '../../hooks/usePublicConfig.js';
import AssistHint from '../../components/ui/AssistHint.jsx';
import PriorityChip from '../../components/common/PriorityChip.jsx';
import ExpiryCountdown from '../../components/common/ExpiryCountdown.jsx';
import PriorityFilterChips from '../../components/common/PriorityFilterChips.jsx';
import PriorityLegendPopover from '../../components/common/PriorityLegendPopover.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import usePageMeta from '../../hooks/usePageMeta.js';
import { getApiErrorMessage } from '../../utils/apiError.js';
import { getIntlLocale } from '../../i18n/index.js';

export default function AdminExpiry() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:expiry.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const [searchParams, setSearchParams] = useSearchParams();

  const priorityParam = searchParams.get('priority') || 'all';
  const statusParam = searchParams.get('status') || 'all';
  const pageParam = parseInt(searchParams.get('page') || '1', 10);
  const searchParam = searchParams.get('search') || '';
  const sortParam = searchParams.get('sort') || 'expiryDate';
  const orderParam = searchParams.get('order') || 'asc';

  const [summary, setSummary] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [jobHealth, setJobHealth] = useState(null);
  const [routingWorklist, setRoutingWorklist] = useState(null);
  const [searchInput, setSearchInput] = useState(searchParam);
  const { config } = usePublicConfig();
  const routingEnabled = config?.features?.routingSuggestions !== false;

  // Modal State for Manual Run
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [dryRunLoading, setDryRunLoading] = useState(false);
  const [dryRunResult, setDryRunResult] = useState(null);
  const [realRunLoading, setRealRunLoading] = useState(false);

  // Sync search input with URL query with debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== searchParam) {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          if (searchInput.trim()) next.set('search', searchInput.trim());
          else next.delete('search');
          next.set('page', '1');
          return next;
        });
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [searchInput, searchParam, setSearchParams]);

  const loadJobHealth = useCallback(async () => {
    try {
      const res = await getAdminExpiryJobs(10);
      setJobHealth(res.data);
    } catch (err) {
      console.error('Failed to load job health:', err);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, timeRes] = await Promise.all([
        getExpirySummary(),
        getExpiryTimeline(),
      ]);
      setSummary(sumRes.data);
      setTimeline(timeRes.data?.timeline || []);
    } catch (err) {
      console.error('Failed to load expiry overview:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadItems = useCallback(async () => {
    setItemsLoading(true);
    try {
      const res = await getExpiryItems({
        priority: priorityParam,
        status: statusParam,
        search: searchParam,
        sort: sortParam,
        order: orderParam,
        page: pageParam,
        limit: 15,
      });

      setItems(res.data.items || []);
      setPagination(res.data.pagination || { page: 1, limit: 15, total: 0, pages: 1 });
    } catch (err) {
      console.error('Failed to load expiry items:', err);
    } finally {
      setItemsLoading(false);
    }
  }, [priorityParam, statusParam, searchParam, sortParam, orderParam, pageParam]);

  useEffect(() => {
    loadOverview();
    loadJobHealth();
  }, [loadOverview, loadJobHealth]);

  useEffect(() => {
    if (!routingEnabled) {
      setRoutingWorklist(null);
      return;
    }
    getAdminRoutingWorklist({ limit: 20 })
      .then((res) => setRoutingWorklist(res?.data || null))
      .catch(() => setRoutingWorklist(null));
  }, [routingEnabled]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handlePrioritySelect = (key) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (key === 'all') next.delete('priority');
      else next.set('priority', key);
      next.set('page', '1');
      return next;
    });
  };

  const handleStatusChange = (e) => {
    const val = e.target.value;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val === 'all') next.delete('status');
      else next.set('status', val);
      next.set('page', '1');
      return next;
    });
  };

  const toggleSortOrder = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('order', orderParam === 'asc' ? 'desc' : 'asc');
      return next;
    });
  };

  const goToPage = (p) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('page', p.toString());
      return next;
    });
  };

  // Trigger Modal and initial Dry Run
  const handleOpenRunModal = async () => {
    setIsModalOpen(true);
    setDryRunLoading(true);
    setDryRunResult(null);

    try {
      const res = await runAdminExpiryCheck({ dryRun: true });
      setDryRunResult(res.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:expiry.toasts.dryRunFailed')));
    } finally {
      setDryRunLoading(false);
    }
  };

  // Confirm Real Execution
  const handleExecuteRealRun = async () => {
    setRealRunLoading(true);
    try {
      const res = await runAdminExpiryCheck({ dryRun: false });
      toast.success(
        t('admin:expiry.toasts.completed', {
          newlyExpired: res.data.stats?.newlyExpired || 0,
          priorityChanged: res.data.stats?.priorityChanged || 0,
        })
      );
      setIsModalOpen(false);
      loadOverview();
      loadItems();
      loadJobHealth();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:expiry.toasts.execFailed')));
    } finally {
      setRealRunLoading(false);
    }
  };

  const hasTimelineData = timeline.some((t) => t.count > 0);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-medium text-slate-900 tracking-tight">
              {t('admin:expiry.title')}
            </h1>
            <PriorityLegendPopover />
          </div>
          <p className="text-sm text-text-muted mt-0.5">
            {t('admin:expiry.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenRunModal}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-medium text-sm transition-colors self-start sm:self-auto cursor-pointer"
        >
          <Play size={16} className="fill-current" />
          <span>{t('admin:expiry.runCheckButton')}</span>
        </button>
      </div>

      {/* Expiry Job Health Card */}
      {jobHealth && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <span className="p-2.5 rounded-2xl bg-teal-50 text-primary-700 border border-teal-100">
                <Activity size={20} />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-900">{t('admin:expiry.cron.title')}</h3>
                  {jobHealth.isStale && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                      {t('admin:expiry.cron.staleBadge')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-text-muted">
                  {t('admin:expiry.cron.subtitle')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold ${
                  jobHealth.cronEnabled
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    jobHealth.cronEnabled ? 'bg-emerald-500 ' : 'bg-slate-400'
                  }`}
                />
                {jobHealth.cronEnabled ? t('admin:expiry.cron.active') : t('admin:expiry.cron.disabled')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-text-muted text-xs block">{t('admin:expiry.cron.lastExecution')}</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">
                {jobHealth.lastRun?.startedAt
                  ? new Date(jobHealth.lastRun.startedAt).toLocaleString(intlLocale, {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })
                  : t('admin:expiry.cron.never')}
              </span>
              <span className="text-xs text-slate-500 mt-0.5 block">
                {t('admin:expiry.cron.triggerLine', {
                  trigger: jobHealth.lastRun?.trigger || t('admin:expiry.cron.notAvailable'),
                  duration: jobHealth.lastRun?.durationMs || 0,
                })}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-text-muted text-xs block">{t('admin:expiry.cron.nextScheduledRun')}</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">
                {jobHealth.nextScheduledRun
                  ? new Date(jobHealth.nextScheduledRun).toLocaleString(intlLocale, {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })
                  : t('admin:expiry.cron.notAvailable')}
              </span>
              <span className="text-xs text-slate-500 mt-0.5 block">
                {t('admin:expiry.cron.scheduleLine', { schedule: jobHealth.cronSchedule })}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-text-muted text-xs block">{t('admin:expiry.cron.lastScannedExpired')}</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">
                {t('admin:expiry.cron.scannedCount', { count: jobHealth.lastRun?.stats?.scanned || 0 })}
              </span>
              <span className="text-xs text-rose-600 font-semibold mt-0.5 block">
                {t('admin:expiry.cron.newlyExpiredCount', { count: jobHealth.lastRun?.stats?.newlyExpired || 0 })}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-text-muted text-xs block">{t('admin:expiry.cron.priorityAlerts')}</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">
                {t('admin:expiry.cron.updatedCount', { count: jobHealth.lastRun?.stats?.priorityChanged || 0 })}
              </span>
              <span className="text-xs text-sky-600 font-semibold mt-0.5 block">
                {t('admin:expiry.cron.notificationsCount', { count: jobHealth.lastRun?.stats?.notificationsCreated || 0 })}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Top Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {[
          {
            key: 'critical',
            label: t('admin:expiry.cards.criticalLabel'),
            count: summary?.critical ?? 0,
            sub: t('admin:expiry.cards.criticalSub'),
            icon: AlertTriangle,
            activeColor: 'ring-2 ring-rose-500 bg-rose-50/60',
            iconBg: 'bg-rose-100 text-rose-600',
            badgeBg: 'bg-rose-100 text-rose-700',
          },
          {
            key: 'high',
            label: t('admin:expiry.cards.highLabel'),
            count: summary?.high ?? 0,
            sub: t('admin:expiry.cards.highSub'),
            icon: Clock,
            activeColor: 'ring-2 ring-amber-500 bg-amber-50/60',
            iconBg: 'bg-amber-100 text-amber-600',
            badgeBg: 'bg-amber-100 text-amber-700',
          },
          {
            key: 'medium',
            label: t('admin:expiry.cards.mediumLabel'),
            count: summary?.medium ?? 0,
            sub: t('admin:expiry.cards.mediumSub'),
            icon: Clock,
            activeColor: 'ring-2 ring-sky-500 bg-sky-50/60',
            iconBg: 'bg-sky-100 text-sky-600',
            badgeBg: 'bg-sky-100 text-sky-700',
          },
          {
            key: 'normal',
            label: t('admin:expiry.cards.normalLabel'),
            count: summary?.normal ?? 0,
            sub: t('admin:expiry.cards.normalSub'),
            icon: ShieldCheck,
            activeColor: 'ring-2 ring-emerald-500 bg-emerald-50/60',
            iconBg: 'bg-emerald-100 text-emerald-700',
            badgeBg: 'bg-emerald-100 text-emerald-700',
          },
          {
            key: 'expired',
            label: t('admin:expiry.cards.expiredLabel'),
            count: summary?.expiredTotal ?? 0,
            sub: t('admin:expiry.cards.expiredSub'),
            icon: XCircle,
            activeColor: 'ring-2 ring-slate-500 bg-slate-100/70',
            iconBg: 'bg-slate-200 text-slate-700',
            badgeBg: 'bg-slate-200 text-slate-700',
          },
        ].map((card) => {
          const isSelected = priorityParam === card.key;
          const Icon = card.icon;

          return (
            <button
              key={card.key}
              type="button"
              onClick={() => handlePrioritySelect(isSelected ? 'all' : card.key)}
              className={`p-4 rounded-2xl border text-left bg-white transition-colors duration-200 cursor-pointer shadow-xs hover:shadow-md ${
                isSelected
                  ? `${card.activeColor} border-transparent`
                  : 'border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`p-2 rounded-xl shrink-0 ${card.iconBg}`}>
                  <Icon size={16} />
                </span>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${card.badgeBg}`}>
                  {card.sub}
                </span>
              </div>
              <div className="text-2xl font-medium text-slate-900 tracking-tight">
                {loading ? '...' : card.count}
              </div>
              <div className="text-xs font-semibold text-text-heading mt-0.5">
                {card.label}
              </div>
            </button>
          );
        })}
      </div>

      {/* 12-Month Timeline */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-primary-50 text-primary-700">
              <BarChart2 size={18} />
            </span>
            <div>
              <h3 className="text-base font-semibold text-slate-900">{t('admin:expiry.timeline.title')}</h3>
              <p className="text-xs text-text-muted">
                {t('admin:expiry.timeline.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto text-xs text-text-muted">
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-rose-500" /> {t('admin:expiry.timeline.legendCritical')}
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-amber-500 ml-1.5" /> {t('admin:expiry.timeline.legendHigh')}
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-sky-500 ml-1.5" /> {t('admin:expiry.timeline.legendMedium')}
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-emerald-500 ml-1.5" /> {t('admin:expiry.timeline.legendNormal')}
          </div>
        </div>

        {hasTimelineData ? (
          <div className="h-64 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeline} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '16px',
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="critical" name={t('admin:expiry.timeline.seriesCritical')} stackId="a" fill="#E11D48" />
                <Bar dataKey="high" name={t('admin:expiry.timeline.seriesHigh')} stackId="a" fill="#D97706" />
                <Bar dataKey="medium" name={t('admin:expiry.timeline.seriesMedium')} stackId="a" fill="#0EA5E9" />
                <Bar dataKey="normal" name={t('admin:expiry.timeline.seriesNormal')} stackId="a" fill="#0D9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="py-12 text-center text-text-muted text-xs">
            <Calendar size={32} className="mx-auto mb-2 opacity-50 text-slate-300" />
            {t('admin:expiry.timeline.empty')}
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <PriorityFilterChips
            selected={priorityParam}
            onSelect={handlePrioritySelect}
            counts={{
              totalTracked: summary?.totalTracked,
              critical: summary?.critical,
              high: summary?.high,
              medium: summary?.medium,
              normal: summary?.normal,
              expiredTotal: summary?.expiredTotal,
            }}
          />

          <button
            type="button"
            onClick={() => {
              loadOverview();
              loadItems();
              loadJobHealth();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 self-end lg:self-center cursor-pointer transition-colors"
          >
            <RefreshCw size={13} className={itemsLoading ? 'animate-spin' : ''} />
            <span>{t('admin:expiry.filters.refresh')}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('admin:expiry.filters.searchPlaceholder')}
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary-400/40"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label={t('admin:expiry.filters.statusAria')}
              value={statusParam}
              onChange={handleStatusChange}
              className="py-2 pl-3 pr-8 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-400/40"
            >
              <option value="all">{t('admin:expiry.filters.allStatuses')}</option>
              <option value="pending">{t('admin:expiry.filters.pending')}</option>
              <option value="approved">{t('admin:expiry.filters.approved')}</option>
              <option value="reserved">{t('admin:expiry.filters.reserved')}</option>
              <option value="expired">{t('admin:expiry.filters.expired')}</option>
            </select>

            <button
              type="button"
              onClick={toggleSortOrder}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
              title={t('admin:expiry.filters.sortTitle')}
            >
              <ArrowUpDown size={14} />
              <span>{orderParam === 'asc' ? t('admin:expiry.filters.soonestExpiry') : t('admin:expiry.filters.latestExpiry')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Medicines Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {itemsLoading ? (
          <div className="p-8 space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className=" flex items-center justify-between gap-4">
                <div className="h-4 bg-slate-200 rounded w-1/4" />
                <div className="h-4 bg-slate-200 rounded w-1/6" />
                <div className="h-4 bg-slate-200 rounded w-1/6" />
                <div className="h-4 bg-slate-200 rounded w-1/6" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <Calendar size={32} className="mx-auto mb-2 text-slate-300" />
            <h3 className="text-base font-semibold text-slate-900">{t('admin:expiry.emptyTitle')}</h3>
            <p className="text-xs text-text-muted mt-1">
              {t('admin:expiry.emptyDescription')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('admin:expiry.table.regionAria')}>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/75 border-b border-slate-100 text-slate-500 font-semibold  text-xs">
                <tr>
                  <th className="py-3 px-4">{t('admin:expiry.table.medicineInfo')}</th>
                  <th className="py-3 px-4">{t('admin:expiry.table.donorName')}</th>
                  <th className="py-3 px-4">{t('admin:expiry.table.batchNumber')}</th>
                  <th className="py-3 px-4">{t('admin:expiry.table.quantity')}</th>
                  <th className="py-3 px-4">{t('admin:expiry.table.expiryDate')}</th>
                  <th className="py-3 px-4">{t('admin:expiry.table.shelfLife')}</th>
                  <th className="py-3 px-4">{t('admin:expiry.table.priority')}</th>
                  <th className="py-3 px-4">{t('admin:expiry.table.status')}</th>
                  <th className="py-3 px-4 text-right">{t('admin:expiry.table.donation')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const isMuted = item.isExpired || item.status === 'expired';
                  const expDateFormatted = item.expiryDate
                    ? new Date(item.expiryDate).toLocaleDateString(intlLocale, {
                        month: 'short',
                        year: 'numeric',
                        timeZone: 'Asia/Kolkata',
                      })
                    : '-';

                  return (
                    <tr
                      key={item._id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isMuted ? 'bg-slate-50/50 opacity-75' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        {item.genericName && (
                          <div className="text-xs text-text-muted mt-0.5">
                            {item.genericName}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-medium text-slate-800">
                        {item.donorName || t('admin:expiry.table.anonymousDonor')}
                      </td>

                      <td className="py-3.5 px-4 font-mono font-medium text-slate-700">
                        {item.batchNumber}
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        {item.quantity} {t(`common:units.${item.unit}`, { defaultValue: item.unit })}
                      </td>

                      <td className="py-3.5 px-4 font-medium text-slate-800">
                        {expDateFormatted}
                      </td>

                      <td className="py-3.5 px-4">
                        <ExpiryCountdown
                          daysLeft={item.daysLeft}
                          expiryLabel={item.expiryLabel}
                          isExpired={item.isExpired}
                          compact
                        />
                      </td>

                      <td className="py-3.5 px-4">
                        <PriorityChip
                          priority={item.priority}
                          isExpired={item.isExpired}
                          size="sm"
                        />
                      </td>

                      <td className="py-3.5 px-4">
                        <StatusBadge status={item.status} size="sm" />
                        {item.status === 'reserved' && (
                          <span className="block mt-1 text-xs font-semibold text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200/80 w-max">
                            {t('admin:expiry.table.reservedForNgo')}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {item.donationId ? (
                          <span className="font-mono font-semibold text-slate-700">
                            {item.donationCode || item.donationId}
                          </span>
                        ) : (
                          <span className="text-text-muted">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
        {pagination.pages > 1 && (
          <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <div>
              {t('admin:expiry.pagination.summary', {
                page: pagination.page,
                pages: pagination.pages,
                total: pagination.total,
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => goToPage(pagination.page - 1)}
                disabled={pagination.page <= 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 font-medium"
              >
                {t('admin:expiry.pagination.previous')}
              </button>
              <button
                type="button"
                onClick={() => goToPage(pagination.page + 1)}
                disabled={pagination.page >= pagination.pages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 font-medium"
              >
                {t('admin:expiry.pagination.next')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Part 6: Admin Read-Only "Expiring unmatched donations" Worklist */}
      {routingEnabled && (
        <div
          id="routing-worklist"
          data-testid="admin-routing-worklist"
          className="bg-white rounded-2xl border border-amber-200/80 p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900">
                  {t('admin:expiry.routingWorklist.title')}
                </h3>
                <AssistHint variant="hint" />
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                {t('admin:expiry.routingWorklist.subtitle', {
                  days: routingWorklist?.urgentWindowDays ?? 45,
                })}
              </p>
            </div>
            {routingWorklist && (
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {t('admin:expiry.routingWorklist.bracket7', {
                    count: routingWorklist.summaryByBracket?.critical7 ?? 0,
                  })}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  {t('admin:expiry.routingWorklist.bracket15', {
                    count: routingWorklist.summaryByBracket?.urgent15 ?? 0,
                  })}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
                  {t('admin:expiry.routingWorklist.totalSummary', {
                    items: routingWorklist.totalItems ?? 0,
                    donations: routingWorklist.totalDonations ?? 0,
                  })}
                </span>
              </div>
            )}
          </div>

          {!routingWorklist || (routingWorklist.items || []).length === 0 ? (
            <p className="text-xs text-text-muted py-4 text-center">
              {t('admin:expiry.routingWorklist.empty')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-100 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-2 px-3">{t('admin:expiry.routingWorklist.colDonation')}</th>
                    <th className="py-2 px-3">{t('admin:expiry.routingWorklist.colMedicine')}</th>
                    <th className="py-2 px-3">{t('admin:expiry.routingWorklist.colQty')}</th>
                    <th className="py-2 px-3">{t('admin:expiry.routingWorklist.colCity')}</th>
                    <th className="py-2 px-3">{t('admin:expiry.routingWorklist.colDaysLeft')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {routingWorklist.items.map((row) => (
                    <tr key={row.medicineId} className="hover:bg-slate-50/60">
                      <td className="py-2 px-3 font-mono font-semibold text-slate-800">
                        {row.donationCode}
                      </td>
                      <td className="py-2 px-3">
                        <span className="font-medium text-slate-900">{row.name}</span>
                        <span className="ml-2 font-mono text-[11px] text-slate-500">
                          {row.medicineCode}
                        </span>
                      </td>
                      <td className="py-2 px-3 tabular-nums text-slate-700">
                        {row.quantity} {row.unit}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{row.city}</td>
                      <td className="py-2 px-3 font-semibold tabular-nums text-amber-800">
                        {t('admin:expiry.routingWorklist.daysLeftValue', { days: row.daysLeft })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Recent Expiry Job Runs History Table */}
      {jobHealth?.runs && jobHealth.runs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">{t('admin:expiry.history.title')}</h3>
            <span className="text-xs text-text-muted">{t('admin:expiry.history.subtitle')}</span>
          </div>

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('admin:expiry.history.regionAria')}>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold  text-xs">
                <tr>
                  <th className="py-2.5 px-3">{t('admin:expiry.history.runDate')}</th>
                  <th className="py-2.5 px-3">{t('admin:expiry.history.triggerSource')}</th>
                  <th className="py-2.5 px-3">{t('admin:expiry.history.type')}</th>
                  <th className="py-2.5 px-3">{t('admin:expiry.history.status')}</th>
                  <th className="py-2.5 px-3">{t('admin:expiry.history.duration')}</th>
                  <th className="py-2.5 px-3">{t('admin:expiry.history.itemsScanned')}</th>
                  <th className="py-2.5 px-3">{t('admin:expiry.history.priorityChanged')}</th>
                  <th className="py-2.5 px-3">{t('admin:expiry.history.newlyExpired')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobHealth.runs.map((run) => (
                  <tr key={run._id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {new Date(run.startedAt).toLocaleString(intlLocale, {
                        timeZone: 'Asia/Kolkata',
                        dateStyle: 'short',
                        timeStyle: 'medium',
                      })}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-700">
                      {run.trigger}
                    </td>
                    <td className="py-2.5 px-3">
                      {run.dryRun ? (
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          {t('admin:expiry.history.dryRun')}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {t('admin:expiry.history.liveWrite')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${
                          run.status === 'success'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {run.status === 'success' ? (
                          <CheckCircle2 size={11} />
                        ) : (
                          <AlertCircle size={11} />
                        )}
                        <span>{t(`common:statuses.${run.status}`, { defaultValue: run.status })}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {run.durationMs ? t('admin:expiry.history.durationMs', { ms: run.durationMs }) : '-'}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">
                      {run.stats?.scanned ?? 0}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-sky-700">
                      {run.stats?.priorityChanged ?? 0}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-rose-700">
                      {run.stats?.newlyExpired ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual Run & Dry-Run Preview Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/35">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-primary-50 text-primary-700">
                  <Play size={18} className="fill-current" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {t('admin:expiry.modal.title')}
                  </h3>
                  <p className="text-xs text-text-muted">
                    {t('admin:expiry.modal.subtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={t('admin:expiry.modal.closeAria')}
                onClick={() => setIsModalOpen(false)}
                className="text-text-muted hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            {dryRunLoading ? (
              <div className="py-12 text-center space-y-3">
                <RefreshCw size={28} className="animate-spin text-primary-700 mx-auto" />
                <p className="text-xs text-slate-600 font-medium">
                  {t('admin:expiry.modal.calculating')}
                </p>
              </div>
            ) : dryRunResult ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center justify-between">
                    <span>{t('admin:expiry.modal.impactTitle')}</span>
                    <span className="text-xs font-mono font-semibold text-slate-500">
                      {t('admin:expiry.history.durationMs', { ms: dryRunResult.durationMs })}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center">
                    <div className="p-2 rounded-xl bg-white border border-slate-100">
                      <span className="text-text-muted block text-xs">{t('admin:expiry.modal.scanned')}</span>
                      <strong className="text-slate-900 text-sm">
                        {dryRunResult.stats?.scanned || 0}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white border border-slate-100">
                      <span className="text-text-muted block text-xs">{t('admin:expiry.modal.priorityShift')}</span>
                      <strong className="text-sky-600 text-sm">
                        {dryRunResult.stats?.priorityChanged || 0}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white border border-slate-100">
                      <span className="text-text-muted block text-xs">{t('admin:expiry.modal.newlyExpired')}</span>
                      <strong className="text-rose-600 text-sm">
                        {dryRunResult.stats?.newlyExpired || 0}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl bg-white border border-slate-100">
                      <span className="text-text-muted block text-xs">{t('admin:expiry.modal.donationsAffected')}</span>
                      <strong className="text-amber-600 text-sm">
                        {dryRunResult.stats?.donationsAffected || 0}
                      </strong>
                    </div>
                  </div>
                </div>

                {dryRunResult.sampleChanges && dryRunResult.sampleChanges.length > 0 ? (
                  <div className="space-y-1.5">
                    <h5 className="text-xs font-semibold text-slate-800">
                      {t('admin:expiry.modal.sampleHeading', { count: dryRunResult.sampleChanges.length })}
                    </h5>
                    <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                      {dryRunResult.sampleChanges.map((sample, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/60 text-xs flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{sample.name}</div>
                            <div className="text-xs text-text-muted font-mono">
                              {t('admin:expiry.modal.sampleMeta', { id: sample.medicineId, days: sample.daysLeft })}
                            </div>
                          </div>
                          <div className="text-right text-xs font-semibold shrink-0">
                            {sample.fromStatus !== sample.toStatus ? (
                              <span className="text-rose-600">
                                {sample.fromStatus} → {sample.toStatus}
                              </span>
                            ) : (
                              <span className="text-sky-700">
                                {sample.fromPriority} → {sample.toPriority}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="py-4 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl">
                    <CheckCircle2 size={18} className="mx-auto mb-1 text-emerald-500" />
                    {t('admin:expiry.modal.noChanges')}
                  </div>
                )}
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {t('admin:expiry.modal.cancel')}
              </button>
              <button
                type="button"
                onClick={handleExecuteRealRun}
                disabled={dryRunLoading || realRunLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary-700 text-white text-xs font-semibold shadow-md shadow-primary-500/20 hover:bg-primary-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {realRunLoading ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>{t('admin:expiry.modal.executing')}</span>
                  </>
                ) : (
                  <>
                    <Zap size={14} />
                    <span>{t('admin:expiry.modal.execute')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

