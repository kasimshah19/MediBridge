import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getIntlLocale } from '../../i18n';
import { Link } from 'react-router-dom';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import TransferStatusBadge from '../../components/common/TransferStatusBadge';
import { getMyTransfers } from '../../api/transfer.api';
import { formatPickupAddress } from '../../utils/format';
import { Package, QrCode, ArrowRight, Search } from 'lucide-react';

export const NgoHandoversPage = () => {
  const { t, i18n } = useTranslation('ngo');
  const intlLocale = getIntlLocale(i18n.language);
  usePageMeta({ title: t('handovers.pageTitle') });
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  const fetchTransfers = async () => {
    try {
      setLoading(true);
      const res = await getMyTransfers({
        status: statusFilter === 'all' ? undefined : statusFilter,
      });
      setTransfers(res?.data?.transfers || []);
    } catch (err) {
      console.error('Failed to fetch NGO transfers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransfers();
  }, [statusFilter]);

  const filteredTransfers = transfers.filter((tr) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      tr.transferCode?.toLowerCase().includes(term) ||
      tr.donationId?.donationCode?.toLowerCase().includes(term) ||
      tr.donorDisplayName?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">{t('handovers.title')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {t('handovers.subtitle')}
            </p>
          </div>

          <Link to="/ngo/handover/scan">
            <Button variant="primary" className="flex items-center gap-2 shadow-xs">
              <QrCode className="w-4 h-4" />
              <span>{t('handovers.scanPassBtn')}</span>
            </Button>
          </Link>
        </div>

        {/* Status Tabs & Search Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {['all', 'scheduled', 'partially_completed', 'completed', 'cancelled'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  statusFilter === tab
                    ? 'bg-primary-700 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t(`handovers.tabs.${tab}`)}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-text-muted absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder={t('handovers.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full text-xs pl-9 pr-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500 bg-white"
            />
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center">
            <Spinner size="lg" className="text-primary-700 mb-3" />
            <p className="text-sm font-medium text-slate-500">{t('handovers.loading')}</p>
          </div>
        ) : filteredTransfers.length === 0 ? (
          <EmptyState
            icon={Package}
            title={t('handovers.emptyTitle')}
            description={
              statusFilter === 'all'
                ? t('handovers.emptyAll')
                : t('handovers.emptyFiltered', { status: t(`handovers.tabs.${statusFilter}`) })
            }
            actionLabel={t('handovers.emptyAction')}
            onAction={() => { window.location.href = '/ngo/handover/scan'; }}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredTransfers.map((transfer) => {
              const isScheduled = ['scheduled', 'partially_completed'].includes(transfer.status);
              const itemCount = transfer.items?.length || 0;
              const completedCount = transfer.items?.filter((i) => i.status === 'received').length || 0;

              return (
                <Card
                  key={transfer._id}
                  className="p-5 border border-slate-200 bg-white hover:border-slate-300 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                        {transfer.transferCode}
                      </span>
                      <TransferStatusBadge status={transfer.status} />
                    </div>

                    <h3 className="font-semibold text-slate-900 text-base">
                      {t('handovers.donorPrefix', {
                        name: transfer.donorDisplayName || t('handovers.verifiedDonorFallback'),
                      })}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                      {formatPickupAddress(transfer.donationId?.pickupAddress)}
                    </p>

                    <div className="my-4 py-2.5 px-3 bg-slate-50 border border-slate-100 rounded-lg text-xs space-y-1.5">
                      <div className="flex justify-between text-slate-600">
                        <span>{t('handovers.donationRefLabel')}</span>
                        <strong className="text-slate-800 font-mono">
                          {transfer.donationId?.donationCode || t('handovers.verifiedCodeFallback')}
                        </strong>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>{t('handovers.itemsLabel')}</span>
                        <strong className="text-slate-800">
                          {completedCount > 0
                            ? t('handovers.itemsReceivedOf', { received: completedCount, total: itemCount })
                            : t('handovers.itemsMedicinesCount', { count: itemCount })}
                        </strong>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>{t('handovers.scheduledLabel')}</span>
                        <span>{new Date(transfer.createdAt).toLocaleDateString(intlLocale, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex gap-2">
                    {isScheduled ? (
                      <>
                        <Link to={`/ngo/handover/scan?code=${transfer.transferCode}`} className="flex-1 block">
                          <Button variant="primary" size="sm" className="w-full flex items-center justify-center gap-1.5 text-xs">
                            <QrCode className="w-3.5 h-3.5" />
                            <span>{t('handovers.scanReceiveBtn')}</span>
                          </Button>
                        </Link>
                        <Link to={`/ngo/handovers/${transfer._id}`} className="block">
                          <Button variant="outline" size="sm" className="text-xs px-3">
                            <span>{t('handovers.viewDetailsBtn')}</span>
                          </Button>
                        </Link>
                      </>
                    ) : (
                      <Link to={`/ngo/handovers/${transfer._id}`} className="w-full block">
                        <Button variant="outline" size="sm" className="w-full flex items-center justify-center gap-1.5 text-xs">
                          <span>{t('handovers.viewDetailsBtn')}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                      </Link>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
  );
};

export default NgoHandoversPage;
