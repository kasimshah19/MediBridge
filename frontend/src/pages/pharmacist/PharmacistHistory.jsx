import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Search,
  Filter,
  Calendar,
  Clock,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { getVerificationHistory } from '../../api/verification.api';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import Skeleton from '../../components/ui/Skeleton';
import DecisionChip from '../../components/verification/DecisionChip';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getIntlLocale } from '../../i18n';

const DECISION_FILTER_OPTIONS = [
  { value: '', key: 'all' },
  { value: 'approved', key: 'approved' },
  { value: 'rejected', key: 'rejected' },
  { value: 'more_info_requested', key: 'more_info_requested' },
];

export default function PharmacistHistory() {
  const { t, i18n } = useTranslation(['pharmacist', 'common']);
  const intlLocale = getIntlLocale(i18n.language);

  usePageMeta({ title: t('history.pageTitle') });

  const [history, setHistory] = useState([]);
  const [decisionFilter, setDecisionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Load history records
  useEffect(() => {
    let active = true;
    setLoading(true);

    async function fetchHistory() {
      try {
        const res = await getVerificationHistory({
          decision: decisionFilter || undefined,
          search: debouncedSearch || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          page,
          limit: 15,
        });

        if (active) {
          setHistory(res.data?.history || []);
          setPagination(res.data?.pagination || { totalPages: 1, total: 0 });
        }
      } catch (err) {
        console.error('Failed to load verification history:', err);
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchHistory();
    return () => {
      active = false;
    };
  }, [decisionFilter, debouncedSearch, fromDate, toDate, page]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-heading font-medium text-slate-900 tracking-tight">
          {t('history.title')}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          {t('history.subtitle')}
        </p>
      </div>

      {/* Filter and Search Bar */}
      <Card className="p-4 bg-white border border-slate-200 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
          {/* Search Input */}
          <div className="sm:col-span-4 relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('history.searchPlaceholder')}
              className="w-full pl-9 pr-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-colors"
            />
          </div>

          {/* Decision Select */}
          <div className="sm:col-span-3">
            <select
              aria-label={t('history.decisionAria')}
              value={decisionFilter}
              onChange={(e) => {
                setDecisionFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/50 text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-colors"
            >
              {DECISION_FILTER_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.value}>
                  {t(`history.decisions.${opt.key}`)}
                </option>
              ))}
            </select>
          </div>

          {/* Date range inputs */}
          <div className="sm:col-span-5 flex items-center gap-2">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50/50 text-slate-600 focus:bg-white focus:outline-none"
              title={t('history.fromDateTitle')}
            />
            <span className="text-text-muted text-xs">{t('history.dateTo')}</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50/50 text-slate-600 focus:bg-white focus:outline-none"
              title={t('history.toDateTitle')}
            />
          </div>
        </div>
      </Card>

      {/* History Log Table */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} className="h-16 rounded-2xl w-full" />
          ))}
        </div>
      ) : history.length === 0 ? (
        <Card className="p-8 bg-white border border-slate-200 shadow-soft">
          <EmptyState
            icon={FileText}
            title={t('history.emptyTitle')}
            description={t('history.emptyDesc')}
            actionText={t('history.clearFilters')}
            onAction={() => {
              setDecisionFilter('');
              setSearch('');
              setFromDate('');
              setToDate('');
            }}
          />
        </Card>
      ) : (
        <Card className="bg-white border border-slate-200 shadow-soft overflow-hidden">
          <div className="record-table overflow-x-auto" role="region" aria-label={t('history.tableAria')} tabIndex={0}>
            <table role="table" className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500  text-xs font-semibold">
                  <th className="py-3 px-4">{t('history.colMedicineBatch')}</th>
                  <th className="py-3 px-4">{t('history.colDonation')}</th>
                  <th className="py-3 px-4">{t('history.colDecision')}</th>
                  <th className="py-3 px-4">{t('history.colReason')}</th>
                  <th className="py-3 px-4">{t('history.colRound')}</th>
                  <th className="py-3 px-4 text-right">{t('history.colVerifiedAt')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((record) => (
                  <tr key={record._id} className="hover:bg-slate-50/60 transition-colors">
                    <td data-label={t('history.colMedicineBatch')} className="py-3 px-4 font-semibold text-slate-900">
                      <div>{record.medicineName}</div>
                      <span className="font-mono text-xs text-slate-500 font-normal">
                        {t('history.batchPrefix', { batch: record.batchNumber })}
                      </span>
                    </td>

                    <td data-label={t('history.colDonation')} className="py-3 px-4 font-mono font-medium text-slate-700">
                      {record.donationCode}
                    </td>

                    <td data-label={t('history.colDecision')} className="py-3 px-4">
                      <DecisionChip decision={record.decision} size="sm" />
                    </td>

                    <td data-label={t('history.colReason')} className="py-3 px-4 max-w-xs">
                      {record.reason ? (
                        <p className="text-slate-700 truncate" title={record.reason}>
                          {record.reasonLabel ? <strong>{record.reasonLabel}: </strong> : null}
                          {record.reason}
                        </p>
                      ) : (
                        <span className="text-text-muted">—</span>
                      )}
                    </td>

                    <td data-label={t('history.colRound')} className="py-3 px-4 text-slate-600 font-medium">
                      {t('history.roundValue', { round: record.round })}
                    </td>

                    <td data-label={t('history.colVerifiedAt')} className="py-3 px-4 text-right text-slate-500 whitespace-nowrap">
                      {new Date(record.verifiedAt).toLocaleDateString(intlLocale, {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between p-4 border-t border-slate-200 text-xs text-slate-500">
              <span>
                {t('history.pagination', {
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
        </Card>
      )}
    </div>
  );
}
