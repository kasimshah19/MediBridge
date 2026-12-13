import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Calendar,
  Search,
  Filter,
  ArrowUpDown,
  ExternalLink,
  PlusCircle,
  AlertTriangle,
  Clock,
  ShieldCheck,
  XCircle,
  RefreshCw,
  BarChart2,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { getExpirySummary, getExpiryItems, getExpiryTimeline } from '../../api/expiry.api.js';
import PriorityChip from '../../components/common/PriorityChip.jsx';
import ExpiryCountdown from '../../components/common/ExpiryCountdown.jsx';
import ExpiryAlertBanner from '../../components/common/ExpiryAlertBanner.jsx';
import PriorityFilterChips from '../../components/common/PriorityFilterChips.jsx';
import PriorityLegendPopover from '../../components/common/PriorityLegendPopover.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { usePageMeta } from '../../hooks/usePageMeta.js';
import { getIntlLocale } from '../../i18n';

export default function DonorExpiry() {
  const { t, i18n } = useTranslation(['donor', 'common']);
  const intlLocale = getIntlLocale(i18n.language);

  usePageMeta({ title: t('expiry.pageTitle') });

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
  const [searchInput, setSearchInput] = useState(searchParam);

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

  // Load overall metrics and timeline once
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

  // Load items when query filters change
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
  }, [loadOverview]);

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

  const hasTimelineData = timeline.some((t) => t.count > 0);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[28px] font-medium text-[#171717] leading-[1.15] tracking-[-0.01em]">
              {t('expiry.title')}
            </h1>
            <PriorityLegendPopover />
          </div>
          <p className="text-sm text-[#525252] mt-1">
            {t('expiry.subtitle')}
          </p>
        </div>

        <Link
          to="/donor/donate"
          className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-medium text-sm transition-colors self-start sm:self-auto"
        >
          <PlusCircle size={16} strokeWidth={1.5} />
          <span>{t('expiry.donateMedicines')}</span>
        </Link>
      </div>

      {/* Urgent Shelf-Life Banner */}
      {summary && (
        <ExpiryAlertBanner
          criticalCount={summary.critical || 0}
          expiringIn7Days={summary.expiringIn7Days || 0}
          expiredCount={summary.expiredTotal || 0}
          linkTo="/donor/expiry?priority=critical"
        />
      )}

      {/* Top Summary Cards (Clickable) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          {
            key: 'critical',
            label: t('expiry.cards.critical'),
            count: summary?.critical ?? 0,
            sub: t('expiry.cards.criticalSub'),
            activeBorder: 'border-[#DC2626] bg-[#FEF2F2]/60',
            dotColor: 'bg-[#DC2626]',
          },
          {
            key: 'high',
            label: t('expiry.cards.high'),
            count: summary?.high ?? 0,
            sub: t('expiry.cards.highSub'),
            activeBorder: 'border-[#B45309] bg-[#FFFBEB]/60',
            dotColor: 'bg-[#D97706]',
          },
          {
            key: 'medium',
            label: t('expiry.cards.medium'),
            count: summary?.medium ?? 0,
            sub: t('expiry.cards.mediumSub'),
            activeBorder: 'border-[#0F766E] bg-[#F0FDFA]/60',
            dotColor: 'bg-[#0F766E]',
          },
          {
            key: 'normal',
            label: t('expiry.cards.normal'),
            count: summary?.normal ?? 0,
            sub: t('expiry.cards.normalSub'),
            activeBorder: 'border-[#16A34A] bg-[#F0FDF4]/60',
            dotColor: 'bg-[#16A34A]',
          },
          {
            key: 'expired',
            label: t('expiry.cards.expired'),
            count: summary?.expiredTotal ?? 0,
            sub: t('expiry.cards.expiredSub'),
            activeBorder: 'border-neutral-900/40 bg-[#F4F4F5]',
            dotColor: 'bg-[#737373]',
          },
        ].map((card) => {
          const isSelected = priorityParam === card.key;

          return (
            <button
              key={card.key}
              type="button"
              onClick={() => handlePrioritySelect(isSelected ? 'all' : card.key)}
              className={`p-4 rounded-xl border text-left bg-white transition-colors duration-150 cursor-pointer ${
                isSelected
                  ? card.activeBorder
                  : 'border-neutral-900/8 hover:border-neutral-900/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] text-[#525252]">
                  <span className={`w-1.5 h-1.5 rounded-full ${card.dotColor}`} />
                  {card.label}
                </span>
              </div>
              <div className="text-[28px] font-medium text-[#171717] leading-none tabular-nums">
                {loading ? '—' : card.count}
              </div>
              <div className="text-xs text-text-muted custody-stamp mt-1.5">
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* 12-Month Expiry Timeline Chart */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-primary-50 text-primary-700">
              <BarChart2 size={18} />
            </span>
            <div>
              <h3 className="text-base font-semibold text-slate-900">{t('expiry.chartTitle')}</h3>
              <p className="text-xs text-text-muted">
                {t('expiry.chartSub')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto text-xs text-text-muted">
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-rose-500" /> {t('common:priorities.short.critical')}
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-amber-500 ml-1.5" /> {t('common:priorities.short.high')}
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-sky-500 ml-1.5" /> {t('common:priorities.short.medium')}
            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-emerald-500 ml-1.5" /> {t('common:priorities.short.normal')}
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
                <Bar dataKey="critical" name={t('common:priorities.critical')} stackId="a" fill="#E11D48" />
                <Bar dataKey="high" name={t('common:priorities.high')} stackId="a" fill="#D97706" />
                <Bar dataKey="medium" name={t('common:priorities.medium')} stackId="a" fill="#0EA5E9" />
                <Bar dataKey="normal" name={t('common:priorities.normal')} stackId="a" fill="#0D9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="py-12 text-center text-text-muted text-xs">
            <Calendar size={32} className="mx-auto mb-2 opacity-50 text-slate-300" />
            {t('expiry.noTimelineData')}
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Priority Chips Filter */}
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

          {/* Quick Refresh */}
          <button
            type="button"
            onClick={() => {
              loadOverview();
              loadItems();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 self-end lg:self-center cursor-pointer transition-colors"
          >
            <RefreshCw size={13} className={itemsLoading ? 'animate-spin' : ''} />
            <span>{t('common:actions.refresh')}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 border-t border-slate-100">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('expiry.searchPlaceholder')}
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary-400/40 focus:border-primary-500"
            />
          </div>

          {/* Status Select */}
          <div className="flex items-center gap-2">
            <select
              aria-label={t('expiry.statusFilterAria')}
              value={statusParam}
              onChange={handleStatusChange}
              className="py-2 pl-3 pr-8 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-400/40"
            >
              <option value="all">{t('expiry.allStatuses')}</option>
              <option value="pending">{t('common:statuses.pending')}</option>
              <option value="approved">{t('common:statuses.approved')}</option>
              <option value="reserved">{t('common:statuses.reserved')}</option>
              <option value="expired">{t('common:statuses.expired')}</option>
            </select>

            {/* Sort Toggle */}
            <button
              type="button"
              onClick={toggleSortOrder}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
              title={t('expiry.sortTitle')}
            >
              <ArrowUpDown size={14} />
              <span>{orderParam === 'asc' ? t('expiry.soonestExpiry') : t('expiry.latestExpiry')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Medicines Table / Cards */}
      <div className="bg-white rounded-xl border border-neutral-900/8 shadow-soft overflow-hidden">
        {itemsLoading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center justify-between gap-4">
                <div className="h-4 bg-[#EFEFEF] rounded w-1/4" />
                <div className="h-4 bg-[#EFEFEF] rounded w-1/6" />
                <div className="h-4 bg-[#EFEFEF] rounded w-1/6" />
                <div className="h-4 bg-[#EFEFEF] rounded w-1/6" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="w-10 h-10 rounded-lg bg-[#F4F4F5] text-text-muted border border-neutral-900/8 flex items-center justify-center mx-auto mb-3">
              <Calendar size={18} strokeWidth={1.5} />
            </div>
            <h3 className="text-sm font-medium text-[#171717]">
              {t('expiry.emptyTitle')}
            </h3>
            <p className="text-xs text-text-muted max-w-sm mx-auto mt-1 mb-5">
              {searchParam || priorityParam !== 'all' || statusParam !== 'all'
                ? t('expiry.emptyFilteredDesc')
                : t('expiry.emptyInitialDesc')}
            </p>
            {searchParam || priorityParam !== 'all' || statusParam !== 'all' ? (
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="h-8 px-3.5 rounded-lg bg-[#F4F4F5] text-[#171717] text-xs font-medium hover:bg-neutral-200 transition-colors"
              >
                {t('common:actions.clearFilters')}
              </button>
            ) : (
              <Link
                to="/donor/donate"
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#115E59] transition-colors"
              >
                <PlusCircle size={15} strokeWidth={1.5} />
                <span>{t('expiry.donateMedicines')}</span>
              </Link>
            )}
          </div>
        ) : (
          <div>
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFA] border-b border-neutral-900/8 text-text-muted font-medium">
                  <tr>
                    <th className="py-3 px-4 font-medium">{t('expiry.colMedicine')}</th>
                    <th className="py-3 px-4 font-medium">{t('expiry.colBatch')}</th>
                    <th className="py-3 px-4 font-medium">{t('expiry.colQuantity')}</th>
                    <th className="py-3 px-4 font-medium">{t('expiry.colExpiry')}</th>
                    <th className="py-3 px-4 font-medium">{t('expiry.colShelfLife')}</th>
                    <th className="py-3 px-4 font-medium">{t('expiry.colPriority')}</th>
                    <th className="py-3 px-4 font-medium">{t('expiry.colStatus')}</th>
                    <th className="py-3 px-4 font-medium text-right">{t('expiry.colDonation')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-900/8">
                  {items.map((item) => {
                    const isMuted = item.isExpired || item.status === 'expired';
                    const expDateFormatted = item.expiryDate
                      ? new Date(item.expiryDate).toLocaleDateString(intlLocale, {
                          month: 'short',
                          year: 'numeric',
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
                          {isMuted && (
                            <div className="text-xs text-rose-600 mt-1 font-semibold">
                              {t('expiry.expiredHint')}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 font-mono font-medium text-slate-700">
                          {item.batchNumber}
                        </td>

                        <td className="py-3.5 px-4 font-semibold text-slate-900">
                          {item.quantity} {item.unit}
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
                              {t('expiry.reservedMatch')}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          {item.donationId ? (
                            <Link
                              to={`/donor/donations/${item.donationId}`}
                              className="inline-flex items-center gap-1 font-semibold text-primary-700 hover:text-primary-700 hover:underline"
                            >
                              <span>{item.donationCode || t('common:actions.view')}</span>
                              <ExternalLink size={12} />
                            </Link>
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

            {/* Mobile Cards View */}
            <div className="md:hidden divide-y divide-slate-100">
              {items.map((item) => {
                const isMuted = item.isExpired || item.status === 'expired';
                const expDateFormatted = item.expiryDate
                  ? new Date(item.expiryDate).toLocaleDateString(intlLocale, {
                      month: 'short',
                      year: 'numeric',
                    })
                  : '-';

                return (
                  <div
                    key={item._id}
                    className={`p-4 space-y-3 ${isMuted ? 'bg-slate-50/70 opacity-80' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">{item.name}</h4>
                        {item.genericName && (
                          <p className="text-xs text-text-muted">{item.genericName}</p>
                        )}
                      </div>
                      <PriorityChip
                        priority={item.priority}
                        isExpired={item.isExpired}
                        size="sm"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-text-muted block text-xs">{t('expiry.colBatch')}</span>
                        <span className="font-mono font-medium">{item.batchNumber}</span>
                      </div>
                      <div>
                        <span className="text-text-muted block text-xs">{t('expiry.colQuantity')}</span>
                        <span className="font-semibold">{item.quantity} {item.unit}</span>
                      </div>
                      <div>
                        <span className="text-text-muted block text-xs">{t('expiry.expiryMonthLabel')}</span>
                        <span className="font-medium">{expDateFormatted}</span>
                      </div>
                      <div>
                        <span className="text-text-muted block text-xs">{t('expiry.colStatus')}</span>
                        <StatusBadge status={item.status} size="sm" />
                        {item.status === 'reserved' && (
                          <span className="block mt-1 text-xs font-semibold text-teal-800 bg-teal-50 px-1 py-0.5 rounded border border-teal-200/80 w-max">
                            {t('common:statuses.reserved')}
                          </span>
                        )}
                      </div>
                    </div>

                    <ExpiryCountdown
                      daysLeft={item.daysLeft}
                      expiryLabel={item.expiryLabel}
                      isExpired={item.isExpired}
                    />

                    {isMuted && (
                      <p className="text-xs text-rose-600 font-medium">
                        {t('expiry.expiredMobileHint')}
                      </p>
                    )}

                    {item.donationId && (
                      <div className="pt-2 border-t border-slate-100 flex justify-end">
                        <Link
                          to={`/donor/donations/${item.donationId}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:text-primary-700"
                        >
                          <span>{t('expiry.donationPrefix', { code: item.donationCode || '' })}</span>
                          <ExternalLink size={12} />
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Pagination Controls */}
            {pagination.pages > 1 && (
              <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <div>
                  {t('expiry.pagination', {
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
                    {t('common:pagination.previous')}
                  </button>
                  <button
                    type="button"
                    onClick={() => goToPage(pagination.page + 1)}
                    disabled={pagination.page >= pagination.pages}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 font-medium"
                  >
                    {t('common:pagination.next')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

