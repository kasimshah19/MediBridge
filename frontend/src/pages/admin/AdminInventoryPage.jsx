import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Boxes, Search, Info } from 'lucide-react';
import PageHeader from '../../components/layout/PageHeader';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import RequestError from '../../components/ui/RequestError';
import usePageMeta from '../../hooks/usePageMeta';
import useDebounce from '../../hooks/useDebounce';
import { getApiErrorMessage } from '../../utils/apiError';
import { getAdminInventoryOverview } from '../../api/inventory.api';

export default function AdminInventoryPage() {
  const { t } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:inventory.pageTitle'), noIndex: true });

  const [totals, setTotals] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 350);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminInventoryOverview({
        search: debouncedSearch || undefined,
        page,
        limit: 20,
      });
      setTotals(res.data?.totals || null);
      setOrganizations(res.data?.organizations || []);
      setPagination(res.data?.pagination || { total: 0, page: 1, totalPages: 1 });
    } catch (err) {
      setError(getApiErrorMessage(err, t('admin:inventory.loadError')));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, t]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  return (
    <div className="space-y-6">
      <PageHeader title={t('admin:inventory.title')} subtitle={t('admin:inventory.subtitle')} />

      <div
        role="note"
        className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 text-xs text-[#115E59]"
      >
        <Info size={16} strokeWidth={1.75} className="shrink-0 mt-0.5 text-[#0F766E]" />
        <p>{t('admin:inventory.privacyBanner')}</p>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <RequestError title={t('admin:inventory.loadError')} message={error} onRetry={loadOverview} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title={t('admin:inventory.totals.organizations')}
              value={totals?.organizations || 0}
              description={t('admin:inventory.totals.lotsCount', {
                count: totals?.lotsCount || 0,
              })}
            />
            <StatCard
              title={t('admin:inventory.totals.unitsReceived')}
              value={totals?.unitsReceived || 0}
              description={t('admin:inventory.totals.inStockSub', {
                count: totals?.unitsInStock || 0,
              })}
            />
            <StatCard
              title={t('admin:inventory.totals.unitsDispensed')}
              value={totals?.unitsDispensed || 0}
              description={t('admin:inventory.totals.dispensedSub')}
            />
            <StatCard
              title={t('admin:inventory.totals.expiredOrWrittenOff')}
              value={(totals?.unitsWrittenOff || 0) + (totals?.expiredStockUnits || 0)}
              description={t('admin:inventory.totals.writtenOffSub', {
                writtenOff: totals?.unitsWrittenOff || 0,
                expired: totals?.expiredStockUnits || 0,
              })}
            />
          </div>

          <Card className="p-4 space-y-4">
            <div className="relative max-w-md">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder={t('admin:inventory.searchPlaceholder')}
                aria-label={t('admin:inventory.searchPlaceholder')}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-neutral-900/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
              />
            </div>

            {organizations.length === 0 ? (
              <EmptyState
                icon={Boxes}
                title={t('admin:inventory.emptyTitle')}
                description={t('admin:inventory.emptyDesc')}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-900/8 text-[11px] uppercase tracking-wider text-text-muted">
                      <th className="py-2.5 pr-4 font-medium">
                        {t('admin:inventory.table.organization')}
                      </th>
                      <th className="py-2.5 px-3 font-medium">
                        {t('admin:inventory.table.location')}
                      </th>
                      <th className="py-2.5 px-3 font-medium">
                        {t('admin:inventory.table.lots')}
                      </th>
                      <th className="py-2.5 px-3 font-medium">
                        {t('admin:inventory.table.received')}
                      </th>
                      <th className="py-2.5 px-3 font-medium">
                        {t('admin:inventory.table.inStock')}
                      </th>
                      <th className="py-2.5 px-3 font-medium">
                        {t('admin:inventory.table.dispensed')}
                      </th>
                      <th className="py-2.5 px-3 font-medium">
                        {t('admin:inventory.table.writtenOff')}
                      </th>
                      <th className="py-2.5 pl-3 font-medium">
                        {t('admin:inventory.table.expiredStock')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-900/6 text-xs">
                    {organizations.map((org) => (
                      <tr key={org.organizationId} className="hover:bg-[#FAFAFA]">
                        <td className="py-3 pr-4 font-medium text-[#171717]">{org.name}</td>
                        <td className="py-3 px-3 text-[#525252]">
                          {[org.city, org.state].filter(Boolean).join(', ')}
                        </td>
                        <td className="py-3 px-3 tabular-nums">{org.lotsCount}</td>
                        <td className="py-3 px-3 tabular-nums">{org.unitsReceived}</td>
                        <td className="py-3 px-3 font-medium text-[#0F766E] tabular-nums">
                          {org.unitsInStock}
                        </td>
                        <td className="py-3 px-3 tabular-nums">{org.unitsDispensed}</td>
                        <td className="py-3 px-3 tabular-nums">{org.unitsWrittenOff}</td>
                        <td className="py-3 pl-3 tabular-nums text-rose-700">
                          {org.expiredStockUnits}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between pt-3 border-t border-neutral-900/8 text-xs text-text-muted">
                <span>
                  {t('common:pagination.pageOf', {
                    page: pagination.page,
                    total: pagination.totalPages,
                  })}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    {t('common:pagination.previous')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {t('common:pagination.next')}
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
