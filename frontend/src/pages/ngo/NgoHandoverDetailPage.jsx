import TransferProgress from '../../components/common/TransferProgress';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getIntlLocale } from '../../i18n';
import { getApiErrorMessage } from '../../utils/apiError';
import { useParams, Link } from 'react-router-dom';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import TransferStatusBadge from '../../components/common/TransferStatusBadge';
import ReceiptButton from '../../components/common/ReceiptButton';
import PickupScheduleCard from '../../components/handover/PickupScheduleCard';
import HandoverRatingCard from '../../components/safety/HandoverRatingCard';
import ReportProblemButton from '../../components/safety/ReportProblemButton';
import { getTransferById } from '../../api/transfer.api';
import { formatPickupAddress } from '../../utils/format';
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  Clock,
  Package,
  ShieldCheck,
  QrCode,
} from 'lucide-react';

export const NgoHandoverDetailPage = () => {
  const { t, i18n } = useTranslation(['ngo', 'common']);
  const intlLocale = getIntlLocale(i18n.language);
  usePageMeta({ title: t('handoverDetail.pageTitle') });
  const { id } = useParams();
  const [transfer, setTransfer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchTransfer = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getTransferById(id);
      setTransfer(res?.data || null);
    } catch (err) {
      console.error('Failed to fetch transfer:', err);
      setError(getApiErrorMessage(err, t('handoverDetail.notFoundError')));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransfer();
  }, [id]);

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center">
        <Spinner size="lg" className="text-primary-700 mb-3" />
        <p className="text-sm font-medium text-slate-500">{t('handoverDetail.loading')}</p>
      </div>
    );
  }

  if (error || !transfer) {
    return (
      <div className="py-16 text-center max-w-md mx-auto">
        <Package className="w-12 h-12 text-text-muted mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-800">{t('handoverDetail.notFoundTitle')}</h2>
        <p className="text-sm text-slate-500 mt-1 mb-6">{error || t('handoverDetail.notFoundFallback')}</p>
        <Link to="/ngo/handovers">
          <Button variant="outline" size="sm">
            <ArrowLeft className="w-4 h-4 mr-2" />
            {t('handoverDetail.backToHandovers')}
          </Button>
        </Link>
      </div>
    );
  }

  const isScheduled = ['scheduled', 'partially_completed'].includes(transfer.status);
  const isCompleted = transfer.status === 'completed';

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <TransferProgress transfer={transfer} />
        {/* Back Link & Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Link
              to="/ngo/handovers"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-2 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('handoverDetail.backToHandovers')}</span>
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold text-slate-900 tracking-tight font-mono">
                {transfer.transferCode || transfer._id || t('handoverDetail.pageTitle')}
              </h1>
              <TransferStatusBadge status={transfer.status} />
            </div>
            {transfer.createdAt && (
              <p className="text-xs text-slate-500 mt-1">
                {t('handoverDetail.createdOn', {
                  date: new Date(transfer.createdAt).toLocaleString(intlLocale, {
                    timeZone: 'Asia/Kolkata',
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isScheduled && (
              <Link to={`/ngo/handover/scan?code=${transfer.transferCode}`}>
                <Button variant="primary" size="md" className="flex items-center gap-2">
                  <QrCode className="w-4 h-4" />
                  <span>{t('handoverDetail.scanReceiveBtn')}</span>
                </Button>
              </Link>
            )}

            {(isCompleted || transfer.status === 'partially_completed') && (
              <ReceiptButton
                transferId={transfer._id}
                transferCode={transfer.transferCode}
                variant="primary"
              />
            )}

            <ReportProblemButton
              targetType="transfer"
              targetId={transfer._id}
              defaultCategory="other"
              size="sm"
              variant="outline"
            />
          </div>
        </div>

        <PickupScheduleCard
          transferId={transfer._id}
          transferCode={transfer.transferCode}
          transferStatus={transfer.status}
          role="ngo"
        />

        <HandoverRatingCard
          transferId={transfer._id}
          transferStatus={transfer.status}
          hasReceivedItem={(transfer.items || []).some((i) => i.status === 'received')}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Donor Summary Card */}
          <Card className="p-5 border border-slate-200 bg-white">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-800  mb-3">
              <Package className="w-4 h-4 text-primary-700" />
              <span>{t('handoverDetail.donorSectionTitle')}</span>
            </div>

            <h3 className="font-semibold text-slate-900 text-base">
              {t('handoverDetail.donorPrefix', {
                name: transfer.donorDisplayName || t('handoverDetail.verifiedDonorFallback'),
              })}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('handoverDetail.pickupPrefix', { address: formatPickupAddress(transfer.donationId?.pickupAddress) })}
            </p>

            <div className="mt-4 pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>{t('handoverDetail.donationRefLabel')}</span>
                <span className="font-mono font-semibold text-slate-800">
                  {transfer.donationId?.donationCode || t('handoverDetail.verifiedDonationFallback')}
                </span>
              </div>
              <div className="flex justify-between">
                <span>{t('handoverDetail.privacyStatusLabel')}</span>
                <span className="text-slate-500">{t('handoverDetail.privacyStatusVal')}</span>
              </div>
            </div>
          </Card>

          {/* Transfer Timeline & Status */}
          <Card className="p-5 border border-slate-200 bg-white">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700  mb-3">
              <Clock className="w-4 h-4 text-slate-500" />
              <span>{t('handoverDetail.statusSectionTitle')}</span>
            </div>

            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>{t('handoverDetail.claimRefLabel')}</span>
                <span className="font-mono font-semibold text-slate-800">
                  {transfer.claimId?.claimCode || t('handoverDetail.verifiedClaimFallback')}
                </span>
              </div>

              {transfer.completedAt && (
                <div className="flex justify-between pt-2 border-t border-slate-100">
                  <span>{t('handoverDetail.completedAtLabel')}</span>
                  <span className="text-slate-800 font-medium">
                    {new Date(transfer.completedAt).toLocaleString(intlLocale, {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}{' '}
                    IST
                  </span>
                </div>
              )}

              {transfer.cancelReason && (
                <div className="pt-2 border-t border-slate-100 text-rose-700">
                  <span className="font-semibold block">{t('handoverDetail.cancelReasonLabel')}</span>
                  <p className="mt-0.5">{transfer.cancelReason}</p>
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Handover Items Manifest Table */}
        <Card className="p-5 border border-slate-200 bg-white">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-slate-900 text-base">{t('handoverDetail.manifestTitle')}</h3>
            <span className="text-xs text-slate-500">
              {t('handoverDetail.itemCount', { count: transfer.items?.length || 0 })}
            </span>
          </div>

          <div className="record-table overflow-x-auto" role="region" aria-label={t('handoverDetail.tableAria')} tabIndex={0}>
            <table role="table" className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold  border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">{t('handoverDetail.colMedicine')}</th>
                  <th className="py-2.5 px-3">{t('handoverDetail.colBatch')}</th>
                  <th className="py-2.5 px-3">{t('handoverDetail.colExpiry')}</th>
                  <th className="py-2.5 px-3 text-right">{t('handoverDetail.colOffered')}</th>
                  <th className="py-2.5 px-3 text-right">{t('handoverDetail.colReceived')}</th>
                  <th className="py-2.5 px-3">{t('handoverDetail.colStatus')}</th>
                  <th className="py-2.5 px-3">{t('handoverDetail.colLabelCheck')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfer.items?.map((item, idx) => {
                  const snap = item.snapshot || {};
                  const isReceived = item.status === 'received';
                  const isRejected = item.status === 'rejected';

                  return (
                    <tr key={item._id || idx} className="hover:bg-slate-50/50">
                      <td data-label={t('handoverDetail.colMedicine')} className="py-3 px-3 font-medium text-slate-900">
                        <div>{snap.name}</div>
                        <div className="font-mono text-xs text-text-muted">{item.medicineCode}</div>
                      </td>
                      <td data-label={t('handoverDetail.colBatch')} className="py-3 px-3 font-mono text-slate-600">{snap.batchNumber}</td>
                      <td data-label={t('handoverDetail.colExpiry')} className="py-3 px-3 text-slate-600">
                        {snap.expiryDate
                          ? new Date(snap.expiryDate).toLocaleDateString(intlLocale, {
                              month: 'short',
                              year: 'numeric',
                            })
                          : t('handoverDetail.na')}
                      </td>
                      <td data-label={t('handoverDetail.colOffered')} className="py-3 px-3 text-right text-slate-700 font-medium">
                        {snap.quantity} {snap.unit}
                      </td>
                      <td data-label={t('handoverDetail.colReceived')} className="py-3 px-3 text-right font-semibold text-slate-800">
                        {item.receivedQuantity ? `${item.receivedQuantity} ${snap.unit}` : '-'}
                      </td>
                      <td data-label={t('handoverDetail.colStatus')} className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                            isReceived
                              ? 'bg-emerald-50 text-emerald-700'
                              : isRejected
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isReceived && <CheckCircle className="w-3 h-3" />}
                          {isRejected && <XCircle className="w-3 h-3" />}
                          {!isReceived && !isRejected && <Clock className="w-3 h-3" />}
                          {t(`common:statuses.${item.status}`, { defaultValue: item.status })}
                        </span>
                      </td>
                      <td data-label={t('handoverDetail.colLabelCheck')} className="py-3 px-3 text-slate-500">
                        {item.labelVerified ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 text-xs font-semibold">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>{t('handoverDetail.qrVerified')}</span>
                          </span>
                        ) : (
                          <span className="text-xs text-text-muted">{t('handoverDetail.manualCheck')}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
  );
};

export default NgoHandoverDetailPage;
