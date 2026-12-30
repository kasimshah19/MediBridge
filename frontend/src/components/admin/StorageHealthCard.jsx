import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Database,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Camera,
  ShieldAlert,
  TrendingUp,
  HardDrive,
  ExternalLink,
} from 'lucide-react';
import Card from '../ui/Card';
import RequestError from '../ui/RequestError';
import { formatDateIST, formatNumberIndian } from '../../utils/format';

const StorageGrowthChart = lazy(() => import('./StorageGrowthChart'));

function toMb(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round((n / (1024 * 1024)) * 100) / 100;
}

function toKb(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round((n / 1024) * 10) / 10;
}

export default function StorageHealthCard({
  storage,
  loading = false,
  error = false,
  onRetry = null,
  sentryTestEnabled = false,
  sendingTestError = false,
  onTriggerSentryTest = null,
}) {
  const { t } = useTranslation(['admin', 'common']);

  if (loading && !storage) {
    return (
      <Card className="p-4 sm:p-5 animate-pulse" aria-busy="true">
        <div className="h-5 w-56 bg-neutral-200 rounded mb-2" />
        <div className="h-3 w-72 bg-neutral-100 rounded mb-4" />
        <div className="h-2.5 w-full bg-neutral-200 rounded-full mb-3" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="h-14 bg-neutral-100 rounded-xl" />
          <div className="h-14 bg-neutral-100 rounded-xl" />
          <div className="h-14 bg-neutral-100 rounded-xl" />
        </div>
      </Card>
    );
  }

  if (error && !storage) {
    return (
      <RequestError
        title={t('admin:dashboard.storage.errorTitle')}
        message={t('admin:dashboard.storage.errorMsg')}
        onRetry={onRetry}
      />
    );
  }

  if (!storage) {
    return null;
  }

  const pct = Number.isFinite(storage.usagePercent)
    ? Math.min(100, Math.max(0, storage.usagePercent))
    : 0;
  const usedMb = Number.isFinite(storage.usedMb) ? storage.usedMb : 0;
  const quotaMb = Number.isFinite(storage.quotaMb) ? storage.quotaMb : 512;
  const warnPct = Number.isFinite(storage.thresholds?.warnPercent)
    ? storage.thresholds.warnPercent
    : 70;
  const criticalPct = Number.isFinite(storage.thresholds?.criticalPercent)
    ? storage.thresholds.criticalPercent
    : 85;
  const indexMb = toMb(storage.indexBytes);
  const gridfsFiles = Number.isFinite(storage.gridfs?.filesCount)
    ? storage.gridfs.filesCount
    : 0;
  const gridfsMb = toMb(storage.gridfs?.dataBytes);
  const ttlCount = Array.isArray(storage.ttlIndexes) ? storage.ttlIndexes.length : 0;

  const tier = storage.tier || 'ok';
  const tierLabel =
    tier === 'critical'
      ? t('admin:dashboard.storage.tierCritical')
      : tier === 'warning'
      ? t('admin:dashboard.storage.tierWarning')
      : t('admin:dashboard.storage.tierOk');
  const badgeStyle =
    tier === 'critical'
      ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#B91C1C]/25'
      : tier === 'warning'
      ? 'bg-[#FFFBEB] text-[#B45309] border-[#B45309]/25'
      : 'bg-[#F0FDF4] text-[#15803D] border-[#15803D]/25';
  const barColor =
    tier === 'critical'
      ? 'bg-[#DC2626]'
      : tier === 'warning'
      ? 'bg-[#D97706]'
      : 'bg-[#0F766E]';

  const history = Array.isArray(storage.history) ? storage.history : [];
  const topCollections = Array.isArray(storage.topCollections) ? storage.topCollections : [];
  const remedies =
    Array.isArray(storage.remedies) && storage.remedies.length > 0
      ? storage.remedies
      : tier === 'critical'
      ? [
          'purge_read_notifications',
          'expire_old_deliveries',
          'compress_photos',
          'archive_audit_logs',
        ]
      : [];

  const daysUntilFull = storage.estimatedDaysUntilFull;
  const daysDisplay =
    typeof daysUntilFull === 'number' && Number.isFinite(daysUntilFull)
      ? t('admin:dashboard.storage.daysValue', { count: daysUntilFull })
      : t('admin:dashboard.storage.notEnoughData');

  const growthPerDayText =
    typeof storage.growthBytesPerDay === 'number' && Number.isFinite(storage.growthBytesPerDay)
      ? t('admin:dashboard.storage.growthRateKb', { kb: toKb(storage.growthBytesPerDay) })
      : t('admin:dashboard.storage.notEnoughData');

  const photos = storage.photos || null;
  const donationsFitDisplay =
    photos && typeof photos.estimatedMoreDonations === 'number' && Number.isFinite(photos.estimatedMoreDonations)
      ? t('admin:dashboard.storage.moreDonationsFit', {
          count: formatNumberIndian(photos.estimatedMoreDonations),
        })
      : t('admin:dashboard.storage.notEnoughData');

  const avgPhotoDisplay =
    photos && typeof photos.avgPhotoBytes === 'number' && Number.isFinite(photos.avgPhotoBytes)
      ? t('admin:dashboard.storage.avgPhotoSizeKb', { kb: toKb(photos.avgPhotoBytes) })
      : t('admin:dashboard.storage.noPhotoData');

  const lastSnapshotJob = storage.lastSnapshotJob || null;
  const failedJobs = Number(storage.failuresSummary?.failedJobsLast7d || 0);
  const failedOutbox = Number(storage.failuresSummary?.failedOutboxCount || 0);
  const hasFailures = failedJobs > 0 || failedOutbox > 0;

  return (
    <Card className="p-4 sm:p-5 space-y-4">
      {/* Header + Progress Bar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FAFAFA] border border-neutral-900/10 flex items-center justify-center shrink-0 text-[#0F766E]">
              <Database size={16} strokeWidth={1.5} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-medium text-[#171717]">
                {t('admin:dashboard.storage.title')}
              </h3>
              <p className="text-xs text-text-muted">
                {t('admin:dashboard.storage.subtitle')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${badgeStyle}`}
            >
              {tier === 'ok' ? (
                <CheckCircle2 size={13} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <AlertTriangle size={13} strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{tierLabel}</span>
            </span>
            <span className="custody-stamp text-xs font-medium text-[#171717]">
              {t('admin:dashboard.storage.usedOfQuota', {
                usedMb,
                quotaMb,
                percent: pct,
              })}
            </span>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label={t('admin:dashboard.storage.title')}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="w-full h-2 rounded-full bg-neutral-200 overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
          <span>
            {t('admin:dashboard.storage.gridfsFiles', {
              count: gridfsFiles,
              mb: gridfsMb,
            })}
          </span>
          <span>{t('admin:dashboard.storage.indexesSize', { mb: indexMb })}</span>
          <span>{t('admin:dashboard.storage.ttlIndexesActive', { count: ttlCount })}</span>
          {sentryTestEnabled && typeof onTriggerSentryTest === 'function' && (
            <button
              type="button"
              onClick={onTriggerSentryTest}
              disabled={sendingTestError}
              className="ml-auto text-xs font-medium text-neutral-600 underline hover:text-neutral-900 disabled:opacity-50"
            >
              {sendingTestError
                ? t('admin:dashboard.diagnostics.sendingTestError')
                : t('admin:dashboard.diagnostics.sendTestError')}
            </button>
          )}
        </div>
      </div>

      {/* Warning / Critical Threshold Banner + Cheap Remedies */}
      {(tier === 'warning' || tier === 'critical') && (
        <div
          role={tier === 'critical' ? 'alert' : 'status'}
          className={`rounded-xl border p-3.5 text-xs space-y-2 ${
            tier === 'critical'
              ? 'bg-[#FEF2F2] border-[#B91C1C]/30 text-[#991B1B]'
              : 'bg-[#FFFBEB] border-[#B45309]/30 text-[#92400E]'
          }`}
        >
          <div className="flex items-start gap-2 font-medium">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {tier === 'critical'
                ? t('admin:dashboard.storage.criticalBanner', {
                    percent: pct,
                    threshold: criticalPct,
                  })
                : t('admin:dashboard.storage.warningBanner', {
                    percent: pct,
                    threshold: warnPct,
                  })}
            </span>
          </div>
          {remedies.length > 0 && (
            <div className="pl-6 space-y-1">
              <p className="font-semibold">{t('admin:dashboard.storage.remediesHeading')}</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {remedies.map((key) => (
                  <li key={key}>{t(`admin:dashboard.storage.remedyItems.${key}`)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Estimates, Photo Budget & Job/Failure Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-neutral-200/80 bg-[#FAFAFA] p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
            <TrendingUp size={13} className="text-[#0F766E]" aria-hidden="true" />
            <span>{t('admin:dashboard.storage.runwayLabel')}</span>
          </div>
          <p className="text-sm font-semibold text-[#171717]">{daysDisplay}</p>
          <p className="text-[11px] text-text-muted">{growthPerDayText}</p>
        </div>

        <div className="rounded-xl border border-neutral-200/80 bg-[#FAFAFA] p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
            <Camera size={13} className="text-[#0F766E]" aria-hidden="true" />
            <span>{t('admin:dashboard.storage.photoBudgetLabel')}</span>
          </div>
          <p className="text-sm font-semibold text-[#171717]">{donationsFitDisplay}</p>
          <p className="text-[11px] text-text-muted">{avgPhotoDisplay}</p>
        </div>

        <div className="rounded-xl border border-neutral-200/80 bg-[#FAFAFA] p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
            <Clock size={13} className="text-[#0F766E]" aria-hidden="true" />
            <span>{t('admin:dashboard.storage.snapshotAndHealthLabel')}</span>
          </div>
          <p className="text-xs font-medium text-[#171717]">
            {lastSnapshotJob?.startedAt
              ? t('admin:dashboard.storage.lastSnapshotAt', {
                  date: formatDateIST(lastSnapshotJob.startedAt),
                })
              : t('admin:dashboard.storage.noSnapshotJob')}
          </p>
          <p className="text-[11px] flex items-center gap-1">
            {hasFailures ? (
              <>
                <ShieldAlert size={12} className="text-[#B45309] shrink-0" aria-hidden="true" />
                <span className="text-[#B45309] font-medium">
                  {t('admin:dashboard.storage.failuresFound', {
                    jobs: failedJobs,
                    outbox: failedOutbox,
                  })}
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 size={12} className="text-[#15803D] shrink-0" aria-hidden="true" />
                <span className="text-[#15803D]">
                  {t('admin:dashboard.storage.failuresClear')}
                </span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* Growth Trend Chart & Top Collections Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
        <div className="rounded-xl border border-neutral-200/80 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#171717] flex items-center gap-1.5">
              <TrendingUp size={13} className="text-[#0F766E]" aria-hidden="true" />
              <span>{t('admin:dashboard.storage.growthChartTitle')}</span>
            </span>
            <span className="text-[11px] text-text-muted">
              <a
                href="https://github.com/kasimshah19/MediBridge/blob/main/.github/workflows/backup.yml"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline hover:text-[#171717]"
              >
                <span>{t('admin:dashboard.storage.backupWorkflowNote')}</span>
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            </span>
          </div>
          {history.length > 0 ? (
            <Suspense
              fallback={
                <div className="h-44 w-full bg-neutral-100 rounded-lg animate-pulse" />
              }
            >
              <StorageGrowthChart history={history} quotaMb={quotaMb} />
            </Suspense>
          ) : (
            <div className="h-32 flex items-center justify-center text-xs text-text-muted bg-[#FAFAFA] rounded-lg border border-dashed border-neutral-200 px-4 text-center">
              {t('admin:dashboard.storage.noHistoryChart')}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-neutral-200/80 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#171717]">
            <HardDrive size={13} className="text-[#0F766E]" aria-hidden="true" />
            <span>{t('admin:dashboard.storage.topCollectionsTitle')}</span>
          </div>
          {topCollections.length === 0 ? (
            <div className="h-32 flex items-center justify-center text-xs text-text-muted bg-[#FAFAFA] rounded-lg border border-dashed border-neutral-200 px-4 text-center">
              {t('admin:dashboard.storage.noCollectionsData')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 text-text-muted">
                    <th className="py-1.5 pr-2 font-medium">
                      {t('admin:dashboard.storage.colName')}
                    </th>
                    <th className="py-1.5 px-2 font-medium text-right">
                      {t('admin:dashboard.storage.colDocs')}
                    </th>
                    <th className="py-1.5 px-2 font-medium text-right">
                      {t('admin:dashboard.storage.colAvg')}
                    </th>
                    <th className="py-1.5 pl-2 font-medium text-right">
                      {t('admin:dashboard.storage.colSize')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {topCollections.slice(0, 10).map((col) => (
                    <tr key={col.name} className="text-[#171717]">
                      <td className="py-1.5 pr-2 font-mono text-[11px] truncate max-w-[140px]">
                        {col.name}
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {formatNumberIndian(col.count || 0)}
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums text-text-muted">
                        {t('admin:dashboard.storage.valueBytes', {
                          value: formatNumberIndian(col.avgObjSize || 0),
                        })}
                      </td>
                      <td className="py-1.5 pl-2 text-right tabular-nums font-medium">
                        {t('admin:dashboard.storage.valueKb', {
                          value: toKb(col.totalBytes),
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
