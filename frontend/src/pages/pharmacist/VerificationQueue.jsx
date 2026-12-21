import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ClipboardCheck,
  Search,
  Clock,
  ArrowUpDown,
  Filter,
  MapPin,
  Package,
  ShieldAlert,
  UserCheck,
  ArrowRight,
  Flame,
  Lock,
} from 'lucide-react';
import { getVerificationQueue } from '../../api/verification.api';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import EmptyState from '../../components/ui/EmptyState';
import Skeleton from '../../components/ui/Skeleton';
import PriorityChip from '../../components/common/PriorityChip';
import ExpiryCountdown from '../../components/common/ExpiryCountdown';
import StatusBadge from '../../components/common/StatusBadge';
import SlaBadge from '../../components/verification/SlaBadge';
import RiskBadge from '../../components/risk/RiskBadge';
import SearchAssistChip from '../../components/ui/SearchAssistChip';
import { ReviewQueueArtwork } from '../../components/illustrations/EditorialArtwork';
import { usePageMeta } from '../../hooks/usePageMeta';

const TAB_IDS = ['awaiting', 'mine', 'needs_info', 'all'];
const SORT_VALUES = ['sla_first', 'oldest', 'expiry_soonest', 'newest', 'risk_first'];
const PRIORITY_OPTIONS = [
  { value: '', key: 'all' },
  { value: 'critical', key: 'critical' },
  { value: 'high', key: 'high' },
  { value: 'medium', key: 'medium' },
  { value: 'normal', key: 'normal' },
];

export default function VerificationQueue() {
  const navigate = useNavigate();
  const { t } = useTranslation(['pharmacist', 'common']);

  usePageMeta({ title: t('queue.pageTitle') });

  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'awaiting');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState(searchParams.get('sort') || 'oldest');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState(searchParams.get('risk') === 'flagged' ? 'flagged' : 'all');
  const [slaFilter, setSlaFilter] = useState(searchParams.get('sla') || 'all');
  const [page, setPage] = useState(1);

  const [queue, setQueue] = useState([]);
  const [counts, setCounts] = useState({ awaiting: 0, mine: 0, needs_info: 0, all: 0, flagged: 0, overdue: 0 });
  const [pagination, setPagination] = useState({ totalPages: 1, total: 0 });
  const [searchAssist, setSearchAssist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const isUnfilteredQueue =
    activeTab === 'awaiting' && !search && !debouncedSearch && !priorityFilter && riskFilter !== 'flagged' && slaFilter === 'all';

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Load queue data
  useEffect(() => {
    let active = true;
    setLoading(true);

    async function fetchQueue() {
      setLoadError(false);
      try {
        const res = await getVerificationQueue({
          tab: activeTab,
          priority: priorityFilter || undefined,
          risk: riskFilter !== 'all' ? riskFilter : undefined,
          sla: slaFilter !== 'all' ? slaFilter : undefined,
          search: debouncedSearch || undefined,
          sort: sortBy,
          page,
          limit: 10,
        });

        if (active) {
          setQueue(res.data?.queue || []);
          setCounts(res.data?.counts || { awaiting: 0, mine: 0, needs_info: 0, all: 0, flagged: 0 });
          setPagination(res.data?.pagination || { totalPages: 1, total: 0 });
          setSearchAssist(debouncedSearch ? res.data?.searchAssist || null : null);
        }
      } catch (err) {
        if (active) setLoadError(true);
        console.error('Failed to load verification queue:', err);
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchQueue();
    return () => {
      active = false;
    };
  }, [activeTab, debouncedSearch, sortBy, priorityFilter, riskFilter, slaFilter, page, refreshKey]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-medium text-slate-900 tracking-tight">
            {t('queue.title')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {t('queue.subtitle')}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto pb-px">
        {TAB_IDS.map((tabId) => {
          const isActive = activeTab === tabId;
          const count = counts[tabId] ?? 0;
          return (
            <button
              key={tabId}
              onClick={() => {
                setActiveTab(tabId);
                setPage(1);
              }}
              className={`pb-3 px-3 text-xs sm:text-sm font-semibold flex items-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
                isActive
                  ? 'border-teal-600 text-teal-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
              }`}
            >
              <span>{t(`queue.tabs.${tabId}`)}</span>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  isActive
                    ? 'bg-teal-100 text-teal-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter and Search Bar */}
      <Card className="p-4 bg-white border border-slate-200/90 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="sm:col-span-5 relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('queue.searchPlaceholder')}
              aria-label={t('queue.searchAria')}
              className="w-full pl-9 pr-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-colors"
            />
          </div>

          {/* Sort Select */}
          <div className="sm:col-span-4 relative">
            <select
              aria-label={t('queue.sortAria')}
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-colors"
            >
              {SORT_VALUES.map((val) => (
                <option key={val} value={val}>
                  {t('queue.sortPrefix', { label: t(`queue.sortOptions.${val}`) })}
                </option>
              ))}
            </select>
          </div>

          {/* Priority Filter */}
          <div className="sm:col-span-3 relative">
            <select
              aria-label={t('queue.priorityAria')}
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-colors"
            >
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.value}>
                  {t(`queue.priorityOptions.${opt.key}`)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={riskFilter === 'flagged'}
              onClick={() => {
                setRiskFilter((prev) => (prev === 'flagged' ? 'all' : 'flagged'));
                setPage(1);
              }}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                riskFilter === 'flagged'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ShieldAlert size={14} className="text-amber-700" aria-hidden="true" />
              <span>{t('queue.needsAttentionBtn')}</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900">
                {counts.flagged ?? 0}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={slaFilter === 'overdue'}
              onClick={() => {
                setSlaFilter((prev) => (prev === 'overdue' ? 'all' : 'overdue'));
                setPage(1);
              }}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                slaFilter === 'overdue'
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Clock size={14} className="text-rose-700" aria-hidden="true" />
              <span>{t('queue.overdueOnlyBtn')}</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-900">
                {counts.overdue ?? 0}
              </span>
            </button>
          </div>
          <span className="text-[11px] text-slate-500">
            {t('queue.riskHint')}
          </span>
        </div>
        <SearchAssistChip
          searchAssist={searchAssist}
          onSelectDidYouMean={(name) => setSearch(name)}
          className="mt-2"
        />
      </Card>

      {/* Queue Content */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-28 rounded-2xl w-full" />
          ))}
        </div>
      ) : loadError ? (
        <Card className="p-6 space-y-3">
          <p role="alert" className="text-sm text-[#525252]">{t('queue.loadErrorMsg')}</p>
          <Button variant="outline" size="sm" onClick={() => setRefreshKey(key => key + 1)}>
            {t('queue.tryAgain')}
          </Button>
        </Card>
      ) : queue.length === 0 ? (
        <Card className="p-8 bg-white border border-slate-200/90 shadow-soft">
          <EmptyState
            icon={ClipboardCheck}
            illustration={isUnfilteredQueue ? <ReviewQueueArtwork /> : null}
            title={
              isUnfilteredQueue ? t('queue.emptyUnfilteredTitle') : t('queue.emptyFilteredTitle')
            }
            description={
              isUnfilteredQueue ? t('queue.emptyUnfilteredDesc') : t('queue.emptyFilteredDesc')
            }
            actionLabel={isUnfilteredQueue ? t('queue.refreshQueue') : t('queue.resetFilters')}
            onAction={() => {
              setSearch('');
              setPriorityFilter('');
              setRiskFilter('all');
              setSlaFilter('all');
              setActiveTab('awaiting');
              setPage(1);
              setRefreshKey(key => key + 1);
            }}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {queue.map((card) => {
            const waitingHours = card.waitingHours || 0;

            return (
              <Card
                key={card.donationId}
                className="p-4 sm:p-5 bg-white border border-slate-200 hover:border-slate-300 transition-colors shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                {/* Left block: Code, Donor, Waiting time */}
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono font-semibold text-sm text-slate-900 bg-slate-100 px-2 py-0.5 rounded-lg">
                      {card.donationCode}
                    </span>
                    <StatusBadge status={card.status} size="sm" />
                    <RiskBadge level={card.risk?.level} compact />
                    <SlaBadge sla={card.sla} waitingHours={waitingHours} />
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                    <span>
                      {t('queue.donorLabel')}{' '}
                      <strong className="text-slate-700">{card.donor?.firstName}</strong> ({card.donor?.city})
                    </span>
                    <span>•</span>
                    <span>
                      {t('queue.itemsLabel')}{' '}
                      {t('queue.itemsTotalPending', {
                        total: card.itemCount,
                        pending: card.pendingItemCount,
                      })}
                    </span>
                  </div>

                  {/* Most urgent item display */}
                  {card.mostUrgentItem && (
                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      <span className="text-xs text-text-muted">{t('queue.mostUrgent')}</span>
                      <span className="text-xs font-semibold text-slate-800">
                        {card.mostUrgentItem.name}
                      </span>
                      <PriorityChip priority={card.mostUrgentItem.effectivePriority} size="sm" />
                      <ExpiryCountdown daysLeft={card.mostUrgentItem.daysLeft} size="sm" />
                    </div>
                  )}
                </div>

                {/* Right block: Claim status & Action */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 lg:self-center flex-shrink-0">
                  {/* Claim state */}
                  {card.claim ? (
                    <div
                      className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-1.5 ${
                        card.claim.claimedByMe
                          ? 'bg-teal-50 border-teal-200 text-teal-800 font-semibold'
                          : 'bg-sky-50 border-sky-200 text-sky-800'
                      }`}
                    >
                      {card.claim.claimedByMe ? (
                        <>
                          <UserCheck size={14} className="text-primary-700" />
                          <span>{t('queue.reservedForYou')}</span>
                        </>
                      ) : (
                        <>
                          <Lock size={13} className="text-sky-600" />
                          <span>{t('queue.inReviewBy', { name: card.claim.claimedByName })}</span>
                        </>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-text-muted flex items-center gap-1">
                      <Clock size={13} />
                      {t('queue.unclaimed')}
                    </span>
                  )}

                  <Button
                    size="sm"
                    onClick={() => navigate(`/pharmacist/verification/${card.donationId}`)}
                    className="w-full sm:w-auto text-xs bg-primary-700 hover:bg-primary-800 text-white font-semibold"
                  >
                    <span>{t('queue.inspectReview')}</span>
                    <ArrowRight size={13} className="ml-1.5" />
                  </Button>
                </div>
              </Card>
            );
          })}

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-slate-200 text-xs text-slate-500">
              <span>
                {t('queue.pagination', {
                  page,
                  totalPages: pagination.totalPages,
                  total: pagination.total,
                })}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="text-xs"
                >
                  {t('common:pagination.previous')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="text-xs"
                >
                  {t('common:pagination.next')}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
