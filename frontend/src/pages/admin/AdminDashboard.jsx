import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ArrowRight,
  Activity,
  AlertTriangle,
  Database,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import RequestError from '../../components/ui/RequestError';
import PageHeader from '../../components/layout/PageHeader';
import * as adminApi from '../../api/admin.api';
import { getExpirySummary } from '../../api/expiry.api';
import { getAdminForecastSummary } from '../../api/forecast.api';
import usePageMeta from '../../hooks/usePageMeta';
import { getIntlLocale } from '../../i18n';

export default function AdminDashboard() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:dashboard.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [expirySummary, setExpirySummary] = useState(null);
  const [forecastSummary, setForecastSummary] = useState(null);
  const [systemStorage, setSystemStorage] = useState(null);
  const [sentryTestEnabled, setSentryTestEnabled] = useState(
    () => import.meta.env?.MODE === 'development'
  );
  const [sendingTestError, setSendingTestError] = useState(false);
  const [loading, setLoading] = useState(true);

  const [overviewError, setOverviewError] = useState(false);
  const [expiryError, setExpiryError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt(value => value + 1);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setOverviewError(false);
    setExpiryError(false);
    Promise.allSettled([
      adminApi.getAdminOverview(),
      getExpirySummary(),
    ]).then(([overviewRes, expiryRes]) => {
      if (!active) return;
      const overviewOk = overviewRes.status === 'fulfilled' && overviewRes.value?.data;
      const expiryOk = expiryRes.status === 'fulfilled' && expiryRes.value?.data;
      setOverview(overviewOk ? overviewRes.value.data : null);
      setExpirySummary(expiryOk ? expiryRes.value.data : null);
      setOverviewError(!overviewOk);
      setExpiryError(!expiryOk);
      setLoading(false);
    });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    let active = true;
    getAdminForecastSummary()
      .then((res) => {
        if (active && res?.data) setForecastSummary(res.data);
      })
      .catch(() => {});
    const fetchStorage = Object.keys(adminApi || {}).includes('getAdminSystemStorage')
      ? adminApi.getAdminSystemStorage
      : null;
    if (typeof fetchStorage === 'function') {
      fetchStorage()
        .then((res) => {
          if (active && res?.data) {
            setSystemStorage(res.data);
            if (res.data.sentryTestRoute) {
              setSentryTestEnabled(true);
            }
          }
        })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [attempt]);

  const handleTriggerSentryTest = async () => {
    if (sendingTestError) return;
    setSendingTestError(true);
    try {
      await adminApi.triggerSentryTestError();
    } catch (err) {
      const requestId =
        err?.response?.data?.requestId ||
        err?.response?.headers?.['x-request-id'] ||
        'triggered';
      toast.success(t('admin:dashboard.diagnostics.testErrorSent', { requestId }));
    } finally {
      setSendingTestError(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3">
        <Spinner size="lg" />
        <p className="text-xs text-text-muted">{t('admin:dashboard.loading')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin:dashboard.title')}
        subtitle={t('admin:dashboard.subtitle', { name: user?.name || t('common:roles.admin') })}
        action={
          <div className="flex items-center gap-2">
            <Link to="/admin/audit">
              <Button variant="outline" size="md">
                {t('admin:dashboard.auditTrail')}
              </Button>
            </Link>
            <Link to="/admin/analytics">
              <Button variant="primary" size="md">
                {t('admin:dashboard.analytics')}
                <ArrowRight size={15} strokeWidth={1.5} />
              </Button>
            </Link>
          </div>
        }
      />

      {overview?.donationsAwaitingVerification > 0 && overview?.approvedPharmacists === 0 && (
        <div
          role="alert"
          className="p-4 sm:p-5 rounded-xl bg-[#FFFBEB] border border-[#B45309]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#B45309]/25 text-[#B45309] flex items-center justify-center shrink-0">
              <AlertTriangle size={18} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-sm font-medium text-[#92400E]">
                {t('admin:dashboard.alertNoPharmacistTitle', { count: overview.donationsAwaitingVerification })}
              </h3>
              <p className="text-xs text-[#92400E]/90 mt-0.5">
                {t('admin:dashboard.alertNoPharmacistBody')}
              </p>
            </div>
          </div>
          <Link to="/admin/pharmacists" className="shrink-0">
            <Button variant="primary" size="sm">
              {t('admin:dashboard.alertNoPharmacistReview')}
            </Button>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        <Link to="/admin/verification" className="block">
          <StatCard
            title={t('admin:dashboard.kpis.awaitingVerification')}
            value={overview?.donationsAwaitingVerification ?? '—'}
            description={
              overview?.oldestWaitingHours
                ? t('admin:dashboard.kpis.oldestWaiting', { hours: overview.oldestWaitingHours })
                : overview
                ? t('admin:dashboard.kpis.queueClear')
                : t('admin:dashboard.kpis.summaryUnavailable')
            }
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/organizations?status=pending" className="block">
          <StatCard
            title={t('admin:dashboard.kpis.pendingOrganizations')}
            value={overview?.pendingOrganizations ?? '—'}
            description={t('admin:dashboard.kpis.awaitingReview')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/organizations?status=verified" className="block">
          <StatCard
            title={t('admin:dashboard.kpis.verifiedOrganizations')}
            value={overview?.verifiedOrganizations ?? '—'}
            description={t('admin:dashboard.kpis.activeClinicsNgos')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/pharmacists?status=pending" className="block">
          <StatCard
            title={t('admin:dashboard.kpis.pendingPharmacists')}
            value={overview?.pendingPharmacists ?? '—'}
            description={t('admin:dashboard.kpis.licenseReview')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/expiry?priority=critical" className="block">
          <StatCard
            title={t('admin:dashboard.kpis.criticalExpiring')}
            value={expirySummary?.critical ?? '—'}
            description={t('admin:dashboard.kpis.daysRemaining')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/verification" className="block">
          <StatCard
            title={t('admin:dashboard.kpis.overdueReviews')}
            value={overview?.overdueReviews ?? '—'}
            description={t('admin:dashboard.kpis.overdueReviewsDesc')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/risk" className="block">
          <StatCard
            title={t('admin:dashboard.kpis.highRiskToReview')}
            value={overview?.highRiskAwaitingReview ?? '—'}
            description={t('admin:dashboard.kpis.flaggedAwaitingCheck')}
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <StatCard
          title={t('admin:dashboard.kpis.totalDonors')}
          value={overview?.totalDonors ?? '—'}
          description={t('admin:dashboard.kpis.fromUsers', { count: overview?.totalUsers ?? '—' })}
        />

        <Link to="/admin/forecast" className="block">
          <StatCard
            title={t('admin:dashboard.kpis.demandOutlook')}
            value={
              forecastSummary
                ? forecastSummary.status === 'ready'
                  ? t('admin:dashboard.kpis.readyCount', { count: forecastSummary.medicinesWithSufficientData ?? 0 })
                  : t('admin:dashboard.kpis.monthsProgress', {
                      have: forecastSummary.progress?.have ?? 0,
                      need: forecastSummary.progress?.need ?? 6,
                    })
                : '—'
            }
            description={
              forecastSummary
                ? forecastSummary.status === 'ready'
                  ? t('admin:dashboard.kpis.forecastActive')
                  : t('admin:dashboard.kpis.collectingHistory')
                : t('admin:dashboard.kpis.statisticalEstimate')
            }
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>
      </div>

      {systemStorage && (
        <Card className="p-4 sm:p-5">
          {(() => {
            const pct = Number.isFinite(systemStorage.usagePercent)
              ? Math.min(100, Math.max(0, systemStorage.usagePercent))
              : 0;
            const usedMb = Number.isFinite(systemStorage.usedMb) ? systemStorage.usedMb : 0;
            const quotaMb = Number.isFinite(systemStorage.quotaMb) ? systemStorage.quotaMb : 512;
            const indexMb = Number.isFinite(systemStorage.indexBytes)
              ? Math.round((systemStorage.indexBytes / (1024 * 1024)) * 100) / 100
              : 0;
            const gridfsFiles = Number.isFinite(systemStorage.gridfs?.filesCount)
              ? systemStorage.gridfs.filesCount
              : 0;
            const gridfsMb = Number.isFinite(systemStorage.gridfs?.dataBytes)
              ? Math.round((systemStorage.gridfs.dataBytes / (1024 * 1024)) * 100) / 100
              : 0;
            const ttlCount = Array.isArray(systemStorage.ttlIndexes)
              ? systemStorage.ttlIndexes.length
              : 0;
            const tier = systemStorage.tier || 'ok';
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

            return (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#FAFAFA] border border-neutral-900/10 flex items-center justify-center shrink-0 text-[#0F766E]">
                      <Database size={16} strokeWidth={1.5} />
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
                  <div className="flex items-center gap-2 shrink-0">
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
                  <span>
                    {t('admin:dashboard.storage.indexesSize', { mb: indexMb })}
                  </span>
                  <span>
                    {t('admin:dashboard.storage.ttlIndexesActive', { count: ttlCount })}
                  </span>
                  {sentryTestEnabled && (
                    <button
                      type="button"
                      onClick={handleTriggerSentryTest}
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
            );
          })()}
        </Card>
      )}

      {expiryError && (
        <RequestError
          title={t('admin:dashboard.expiryErrorTitle')}
          message={t('admin:dashboard.expiryErrorMsg')}
          onRetry={retry}
        />
      )}
      {overviewError ? (
        <RequestError
          title={t('admin:dashboard.overviewErrorTitle')}
          message={t('admin:dashboard.overviewErrorMsg')}
          onRetry={retry}
        />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900/8">
              <h3 className="text-base font-medium text-[#171717]">
                {t('admin:dashboard.orgQueue.title')}
              </h3>
              <Link to="/admin/organizations" className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1">
                {t('admin:dashboard.orgQueue.viewAll')}
                <ArrowRight size={13} strokeWidth={1.5} />
              </Link>
            </div>

            {overview?.pendingOrganizations > 0 ? (
              <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#B45309]/20 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-white border border-[#B45309]/20 text-[#B45309] flex items-center justify-center font-medium tabular-nums">
                    {overview.pendingOrganizations}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#92400E]">
                      {t('admin:dashboard.orgQueue.pendingTitle')}
                    </p>
                    <p className="text-xs text-[#92400E]/85">
                      {t('admin:dashboard.orgQueue.description')}
                    </p>
                  </div>
                </div>
                <Link to="/admin/organizations?status=pending">
                  <Button variant="primary" size="sm">
                    {t('admin:dashboard.orgQueue.cta')}
                  </Button>
                </Link>
              </div>
            ) : (
              <EmptyState
                variant="inset"
                icon={CheckCircle2}
                title={t('admin:dashboard.orgQueue.emptyTitle')}
                description={t('admin:dashboard.orgQueue.emptyDescription')}
              />
            )}
          </Card>

          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900/8">
              <h3 className="text-base font-medium text-[#171717]">
                {t('admin:dashboard.pharmQueue.title')}
              </h3>
              <Link to="/admin/pharmacists" className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1">
                {t('admin:dashboard.pharmQueue.viewAll')}
                <ArrowRight size={13} strokeWidth={1.5} />
              </Link>
            </div>

            {overview?.pendingPharmacists > 0 ? (
              <div className="p-4 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-white border border-[#0F766E]/20 text-[#0F766E] flex items-center justify-center font-medium tabular-nums">
                    {overview.pendingPharmacists}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#171717]">
                      {t('admin:dashboard.pharmQueue.pendingTitle')}
                    </p>
                    <p className="text-xs text-[#525252]">
                      {t('admin:dashboard.pharmQueue.description')}
                    </p>
                  </div>
                </div>
                <Link to="/admin/pharmacists?status=pending">
                  <Button variant="primary" size="sm">
                    {t('admin:dashboard.pharmQueue.cta')}
                  </Button>
                </Link>
              </div>
            ) : (
              <EmptyState
                variant="inset"
                icon={CheckCircle2}
                title={t('admin:dashboard.pharmQueue.emptyTitle')}
                description={t('admin:dashboard.pharmQueue.emptyDescription')}
              />
            )}
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card className="p-6">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-900/8 mb-4">
              <h3 className="text-base font-medium text-[#171717]">{t('admin:dashboard.activity.title')}</h3>
              <Link to="/admin/audit" className="text-xs font-medium text-[#0F766E] hover:underline">
                {t('admin:dashboard.activity.fullLog')}
              </Link>
            </div>

            {!overview?.recentActivity || overview.recentActivity.length === 0 ? (
              <EmptyState
                variant="inset"
                icon={Activity}
                title={t('admin:dashboard.activity.emptyTitle')}
                description={t('admin:dashboard.activity.emptyDescription')}
              />
            ) : (
              <div className="space-y-2.5">
                {overview.recentActivity.map((log) => (
                  <div
                    key={log._id}
                    className="p-3 rounded-lg bg-[#FAFAFA] border border-neutral-900/8 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="custody-stamp font-medium text-[#171717] truncate">
                        {log.action}
                      </span>
                      <span className="custody-stamp text-xs text-text-muted shrink-0">
                        {new Date(log.createdAt).toLocaleTimeString(intlLocale, {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                    </div>
                    <p className="text-[#525252] truncate">
                      {log.userId?.name || t('admin:dashboard.activity.systemUser')} ({t(`common:roles.${log.userId?.role || 'system'}`, { defaultValue: log.userId?.role || t('admin:dashboard.activity.systemRole') })})
                    </p>
                    {log.meta && Object.keys(log.meta).length > 0 && (
                      <p className="custody-stamp text-xs text-text-muted truncate">
                        {JSON.stringify(log.meta)}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
      )}
    </div>
  );
}
