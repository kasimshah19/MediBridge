import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import toast from 'react-hot-toast';
import PageHeader from '../../components/layout/PageHeader';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import RequestError from '../../components/ui/RequestError';
import AssistHint from '../../components/ui/AssistHint';
import usePublicConfig from '../../hooks/usePublicConfig';
import usePageMeta from '../../hooks/usePageMeta';
import { getAdminAnomalies, updateAdminAnomaly } from '../../api/anomaly.api';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

const DEEP_LINKS_BY_TYPE = {
  submission_spike: '/admin/donations',
  rejection_rate_jump: '/admin/verification',
  requirement_spike: '/admin/matching',
  slow_organization: '/admin/matching',
  queue_backlog: '/admin/verification',
  handover_overdue_concentration: '/admin/handovers',
  failed_login_spike: '/admin/users',
};

const SEVERITY_STYLES = {
  critical: 'bg-rose-50 text-rose-800 border-rose-200',
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  info: 'bg-sky-50 text-sky-800 border-sky-200',
};

function BaselineComparisonMiniChart({ baseline = 0, value = 0, threshold = 0, t }) {
  const maxVal = Math.max(1, Number(value || 0), Number(baseline || 0), Number(threshold || 0));
  const baselinePct = Math.min(100, Math.round((Number(baseline || 0) / maxVal) * 100));
  const valuePct = Math.min(100, Math.round((Number(value || 0) / maxVal) * 100));
  const thresholdPct = Math.min(100, Math.round((Number(threshold || 0) / maxVal) * 100));

  return (
    <div
      data-testid="anomaly-mini-chart"
      className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2 text-[11px]"
    >
      <div className="flex items-center justify-between text-slate-600 font-medium">
        <span>{t('admin:anomalies.chart.baselineVsValue')}</span>
        <span className="tabular-nums text-slate-500">
          {t('admin:anomalies.chart.thresholdLabel', { threshold })}
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-slate-500">{t('admin:anomalies.chart.baseline')}</span>
          <div className="flex-1 h-2.5 bg-slate-200/70 rounded-full overflow-hidden">
            <div
              className="h-full bg-slate-500 rounded-full"
              style={{ width: `${Math.max(4, baselinePct)}%` }}
            />
          </div>
          <span className="w-12 text-right font-mono tabular-nums text-slate-700">{baseline}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 font-semibold text-slate-800">
            {t('admin:anomalies.chart.observed')}
          </span>
          <div className="flex-1 h-2.5 bg-slate-200/70 rounded-full overflow-hidden relative">
            <div
              className="h-full bg-amber-600 rounded-full"
              style={{ width: `${Math.max(4, valuePct)}%` }}
            />
            {thresholdPct > 0 && thresholdPct <= 100 && (
              <span
                aria-hidden="true"
                className="absolute top-0 bottom-0 w-0.5 bg-rose-600"
                style={{ left: `${thresholdPct}%` }}
              />
            )}
          </div>
          <span className="w-12 text-right font-mono font-semibold tabular-nums text-amber-900">
            {value}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function AdminAnomaliesPage() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:anomalies.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const { config } = usePublicConfig();
  const enabled = config?.features?.anomalyAlerts !== false;

  const [typeFilter, setTypeFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  const [activeAction, setActiveAction] = useState({ id: null, action: null });
  const [noteInput, setNoteInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadAlerts = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminAnomalies({
        type: typeFilter || undefined,
        severity: severityFilter || undefined,
        status: statusFilter || undefined,
        limit: 50,
      });
      setData(res?.data || null);
    } catch (err) {
      setError(getApiErrorMessage(err, t('admin:anomalies.loadError')));
    } finally {
      setLoading(false);
    }
  }, [enabled, typeFilter, severityFilter, statusFilter, t]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleSubmitAction = async (e) => {
    e.preventDefault();
    if (!activeAction.id || !activeAction.action) return;
    setSubmitting(true);
    try {
      await updateAdminAnomaly(activeAction.id, {
        action: activeAction.action,
        note: noteInput.trim(),
      });
      toast.success(
        activeAction.action === 'acknowledge'
          ? t('admin:anomalies.acknowledgedToast')
          : t('admin:anomalies.resolvedToast')
      );
      setActiveAction({ id: null, action: null });
      setNoteInput('');
      await loadAlerts();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:anomalies.updateError')));
    } finally {
      setSubmitting(false);
    }
  };

  if (!enabled) {
    return (
      <div className="space-y-6">
        <PageHeader title={t('admin:anomalies.title')} subtitle={t('admin:anomalies.disabledSubtitle')} />
      </div>
    );
  }

  const summary = data?.summary || {
    open: 0,
    acknowledged: 0,
    resolved: 0,
    autoResolved: 0,
    criticalOpen: 0,
    warningOpen: 0,
  };
  const alerts = data?.alerts || [];
  const baselineHealth = data?.baselineHealth;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin:anomalies.title')}
        subtitle={t('admin:anomalies.subtitle')}
        action={
          <div className="flex items-center gap-2">
            <AssistHint variant="hint" />
            <Button type="button" variant="outline" size="sm" onClick={loadAlerts} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              <span>{t('common:actions.refresh', { defaultValue: 'Refresh' })}</span>
            </Button>
          </div>
        }
      />

      {baselineHealth && !baselineHealth.ready && (
        <div
          data-testid="anomaly-baseline-health"
          className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 flex items-start gap-3 text-xs text-sky-900"
        >
          <Info size={16} className="text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('admin:anomalies.baselineHealthTitle')}</p>
            <p className="mt-0.5">
              {t('admin:anomalies.baselineHealthDesc', {
                required: baselineHealth.requiredDays,
                collected: baselineHealth.collectedDays,
              })}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={t('admin:anomalies.stats.openTitle')}
          value={loading ? '—' : (summary.open ?? 0)}
          description={t('admin:anomalies.stats.openDesc')}
        />
        <StatCard
          title={t('admin:anomalies.stats.criticalTitle')}
          value={loading ? '—' : (summary.criticalOpen ?? 0)}
          description={t('admin:anomalies.stats.criticalDesc')}
        />
        <StatCard
          title={t('admin:anomalies.stats.ackTitle')}
          value={loading ? '—' : (summary.acknowledged ?? 0)}
          description={t('admin:anomalies.stats.ackDesc')}
        />
        <StatCard
          title={t('admin:anomalies.stats.resolvedTitle')}
          value={loading ? '—' : ((summary.resolved ?? 0) + (summary.autoResolved ?? 0))}
          description={t('admin:anomalies.stats.resolvedDesc')}
        />
      </div>

      {/* Filters */}
      <Card className="p-4 flex flex-wrap items-center gap-3">
        <select
          aria-label={t('admin:anomalies.filters.typeAria')}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800"
        >
          <option value="">{t('admin:anomalies.filters.allTypes')}</option>
          {Object.keys(DEEP_LINKS_BY_TYPE).map((tp) => (
            <option key={tp} value={tp}>
              {t(`admin:anomalies.types.${tp}`)}
            </option>
          ))}
        </select>

        <select
          aria-label={t('admin:anomalies.filters.severityAria')}
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800"
        >
          <option value="">{t('admin:anomalies.filters.allSeverities')}</option>
          <option value="critical">{t('admin:anomalies.severities.critical')}</option>
          <option value="warning">{t('admin:anomalies.severities.warning')}</option>
          <option value="info">{t('admin:anomalies.severities.info')}</option>
        </select>

        <select
          aria-label={t('admin:anomalies.filters.statusAria')}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800"
        >
          <option value="">{t('admin:anomalies.filters.allStatuses')}</option>
          <option value="open">{t('admin:anomalies.statuses.open')}</option>
          <option value="acknowledged">{t('admin:anomalies.statuses.acknowledged')}</option>
          <option value="resolved">{t('admin:anomalies.statuses.resolved')}</option>
          <option value="auto_resolved">{t('admin:anomalies.statuses.auto_resolved')}</option>
        </select>
      </Card>

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2">
          <Spinner size="lg" />
          <span className="text-xs text-text-muted">{t('admin:anomalies.loading')}</span>
        </div>
      ) : error ? (
        <RequestError title={t('admin:anomalies.errorTitle')} message={error} onRetry={loadAlerts} />
      ) : alerts.length === 0 ? (
        <div data-testid="anomalies-empty-state">
          <EmptyState
            icon={CheckCircle2}
            title={t('admin:anomalies.emptyTitle')}
            description={t('admin:anomalies.emptyDesc')}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {alerts.map((alert) => {
            const msgKey = (alert.messageKey || '').replace(/^admin:/, '');
            const deepLink = DEEP_LINKS_BY_TYPE[alert.type] || '/admin/dashboard';
            const isActionOpen = activeAction.id === alert._id;
            const canAct = alert.status === 'open' || alert.status === 'acknowledged';

            return (
              <Card
                key={alert._id}
                data-testid={`anomaly-card-${alert.alertCode}`}
                className="p-5 space-y-4 border border-slate-200"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        {alert.alertCode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          SEVERITY_STYLES[alert.severity] || SEVERITY_STYLES.info
                        }`}
                      >
                        {alert.severity === 'critical' ? (
                          <ShieldAlert size={11} aria-hidden="true" />
                        ) : (
                          <AlertTriangle size={11} aria-hidden="true" />
                        )}
                        <span>{t(`admin:anomalies.severities.${alert.severity}`)}</span>
                      </span>
                      <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {t(`admin:anomalies.statuses.${alert.status}`)}
                      </span>
                      <span className="text-xs font-semibold text-slate-900">
                        {t(`admin:anomalies.types.${alert.type}`)}
                      </span>
                    </div>

                    <p className="text-sm text-slate-800 leading-relaxed">
                      {t(msgKey, { ...(alert.params || {}), defaultValue: alert.type })}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span>
                        {t('admin:anomalies.lastSeen', {
                          date: new Date(alert.lastSeenAt).toLocaleString(intlLocale, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }),
                        })}
                      </span>
                      {alert.note && (
                        <span className="text-slate-700 italic">
                          {t('admin:anomalies.notePrefix', { note: alert.note })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link to={deepLink}>
                      <Button variant="outline" size="xs">
                        <span>{t('admin:anomalies.inspectArea')}</span>
                        <ArrowRight size={12} aria-hidden="true" />
                      </Button>
                    </Link>
                    {canAct && (
                      <>
                        {alert.status === 'open' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            data-testid={`ack-btn-${alert.alertCode}`}
                            onClick={() => {
                              setActiveAction({ id: alert._id, action: 'acknowledge' });
                              setNoteInput('');
                            }}
                          >
                            {t('admin:anomalies.ackBtn')}
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="primary"
                          size="xs"
                          data-testid={`resolve-btn-${alert.alertCode}`}
                          onClick={() => {
                            setActiveAction({ id: alert._id, action: 'resolve' });
                            setNoteInput('');
                          }}
                        >
                          {t('admin:anomalies.resolveBtn')}
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                <BaselineComparisonMiniChart
                  baseline={alert.baseline}
                  value={alert.value}
                  threshold={alert.threshold}
                  t={t}
                />

                {isActionOpen && (
                  <form
                    onSubmit={handleSubmitAction}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                  >
                    <label
                      htmlFor={`anomaly-note-${alert._id}`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {activeAction.action === 'acknowledge'
                        ? t('admin:anomalies.ackNoteLabel')
                        : t('admin:anomalies.resolveNoteLabel')}
                    </label>
                    <input
                      id={`anomaly-note-${alert._id}`}
                      type="text"
                      maxLength={300}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder={t('admin:anomalies.notePlaceholder')}
                      className="w-full text-xs rounded-lg border border-slate-300 px-3 py-2 bg-white"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setActiveAction({ id: null, action: null })}
                        disabled={submitting}
                      >
                        {t('common:actions.cancel', { defaultValue: 'Cancel' })}
                      </Button>
                      <Button type="submit" variant="primary" size="xs" disabled={submitting}>
                        {t('admin:anomalies.confirmAction')}
                      </Button>
                    </div>
                  </form>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
