import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  ShieldCheck,
  Download,
  Share2,
  Check,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  HeartHandshake,
  BarChart3,
  Clock,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import Accordion from '../../components/ui/Accordion';
import { getPublicImpact } from '../../api/public.api';
import useCountUp from '../../hooks/useCountUp';
import usePageMeta from '../../hooks/usePageMeta';
import usePublicConfig from '../../hooks/usePublicConfig';
import { formatDateIST } from '../../utils/format';

/**
 * Neutralize spreadsheet formula injection when exporting aggregate impact CSV.
 */
export const sanitizeCsvCell = (val) => {
  if (val === null || val === undefined) return '';
  let str = String(val).trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const buildImpactCsvContent = (impact) => {
  const rows = [
    ['Section', 'Metric / Month (IST)', 'Value', 'Notes'],
    ['Summary', 'Completed Handovers', impact.completedHandovers ?? 0, 'Completed physical handovers'],
    [
      'Summary',
      'Medicines Transferred Units',
      impact.medicinesTransferredUnits ?? 0,
      'Units as declared by donors',
    ],
    ['Summary', 'Verified Organizations', impact.verifiedOrganizations ?? 0, 'Verified NGOs & clinics'],
    [
      'Summary',
      'Cities Covered',
      impact.citiesCovered ?? 0,
      'Only cities with >= 3 contributing records',
    ],
    [
      'Summary',
      'Items Safety Screened Out',
      impact.itemsSafetyScreenedOut ?? 0,
      'Auto-screening, pharmacist rejection, or receipt rejection',
    ],
    ['Summary', 'Pharmacist Verifications', impact.pharmacistVerifications ?? 0, 'Pharmacist reviews'],
    [
      'Summary',
      'Average Days Submit to Handover',
      impact.averageDaysSubmitToHandover === null
        ? 'Insufficient data (<5 completed handovers)'
        : impact.averageDaysSubmitToHandover,
      'Computed once >= 5 handovers complete',
    ],
    [
      'Summary',
      'Units Dispensed (Organizations)',
      impact.unitsDispensedReportedByOrganizations ?? 0,
      'Self-reported by verified organizations',
    ],
    ['Summary', 'Disposals Self-Declared', impact.disposalsSelfDeclared ?? 0, 'Self-declared records'],
    ['Metadata', 'Generated At', impact.generatedAt || '', 'No personal or confidential data'],
    [],
    [
      'Month (IST)',
      'Completed Handovers',
      'Medicines Transferred Units (Donor-Declared)',
      'Pharmacist Verifications',
      'Items Safety Screened Out',
      'Units Dispensed (Self-Reported)',
      'Disposals Self-Declared',
    ],
  ];

  for (const m of impact.monthly || []) {
    rows.push([
      m.month,
      m.completedHandovers ?? 0,
      m.medicinesTransferredUnits ?? 0,
      m.pharmacistVerifications ?? 0,
      m.itemsSafetyScreenedOut ?? 0,
      m.unitsDispensedReported ?? 0,
      m.disposalsSelfDeclared ?? 0,
    ]);
  }

  return `\uFEFF${rows.map((r) => r.map(sanitizeCsvCell).join(',')).join('\n')}`;
};

function CountUpMetricCard({ label, value, description, badgeText }) {
  const animated = useCountUp(Number(value) || 0, 1000);
  return (
    <Card className="p-5 flex flex-col justify-between gap-2.5 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-normal text-[#525252] leading-snug break-words">{label}</p>
        {badgeText && (
          <Badge variant="neutral" className="shrink-0">
            {badgeText}
          </Badge>
        )}
      </div>
      <p className="text-[30px] font-medium text-[#171717] leading-none tabular-nums tracking-[-0.01em]">
        {Number(animated).toLocaleString('en-IN')}
      </p>
      {description && (
        <p className="text-xs font-normal text-[#525252] leading-relaxed break-words">
          {description}
        </p>
      )}
    </Card>
  );
}

const MONTH_OPTIONS = [6, 12, 24];

export default function ImpactPage() {
  const { t } = useTranslation(['public', 'common']);
  const { config } = usePublicConfig();
  usePageMeta({
    title: t('public:impact.metaTitle'),
    description: t('public:impact.metaDescription'),
  });

  const enabled = config?.features?.impactPublic !== false;
  const [months, setMonths] = useState(12);
  const [impact, setImpact] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchImpact = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);
    try {
      const res = await getPublicImpact(months);
      if (res?.success) {
        setImpact(res.data);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [enabled, months]);

  useEffect(() => {
    fetchImpact();
  }, [fetchImpact]);

  const handleCopyShareLink = async () => {
    try {
      const shareUrl = window.location.href;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopied(true);
      toast.success(t('public:impact.linkCopiedToast'));
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error(t('public:impact.copyFailedToast'));
    }
  };

  const handleDownloadCsv = () => {
    if (!impact) return;
    const csv = buildImpactCsvContent(impact);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `medibridge-impact-${months}m.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(t('public:impact.csvDownloadedToast'));
  };

  const methodologyItems = t('public:impact.methodologyItems', { returnObjects: true }) || [];
  const accordionItems = Array.isArray(methodologyItems) ? methodologyItems : [];

  if (!enabled) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Card className="p-8 text-center space-y-3">
          <Info className="w-8 h-8 text-[#525252] mx-auto" strokeWidth={1.5} />
          <h1 className="text-xl font-medium text-[#171717]">
            {t('public:impact.disabledTitle')}
          </h1>
          <p className="text-sm text-[#525252]">{t('public:impact.disabledDesc')}</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10 overflow-x-hidden">
      {/* Header & Controls */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-neutral-900/8 pb-6">
        <div className="space-y-2 max-w-2xl">
          <Badge variant="primary" className="w-fit">
            {t('public:impact.badge')}
          </Badge>
          <h1 className="text-3xl sm:text-4xl font-medium text-[#171717] tracking-[-0.02em]">
            {t('public:impact.heading')}
          </h1>
          <p className="text-sm sm:text-base text-[#525252] leading-relaxed">
            {t('public:impact.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label={t('public:impact.periodAria')}
            className="inline-flex rounded-lg border border-neutral-900/12 bg-white p-0.5"
          >
            {MONTH_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setMonths(opt)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  months === opt
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#525252] hover:text-[#171717]'
                }`}
              >
                {t('public:impact.monthsOption', { count: opt })}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyShareLink}
            aria-label={t('public:impact.shareAria')}
          >
            {copied ? (
              <Check size={14} strokeWidth={1.75} className="text-[#16A34A]" />
            ) : (
              <Share2 size={14} strokeWidth={1.5} />
            )}
            <span>{copied ? t('common:actions.copied') : t('public:impact.shareButton')}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleDownloadCsv}
            disabled={!impact || loading}
            aria-label={t('public:impact.downloadCsvAria')}
          >
            <Download size={14} strokeWidth={1.5} />
            <span>{t('public:impact.downloadCsv')}</span>
          </Button>
        </div>
      </header>

      {/* Loading Skeleton (Fixed Heights to Prevent CLS) */}
      {loading && (
        <div className="space-y-10" role="status" aria-busy="true">
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
            </div>
          </div>
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-[416px] w-full" />
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <Card className="p-8 text-center space-y-3 border-[#DC2626]/20">
          <AlertCircle className="w-7 h-7 text-[#DC2626] mx-auto" strokeWidth={1.5} />
          <h2 className="text-base font-medium text-[#171717]">
            {t('public:impact.errorTitle')}
          </h2>
          <p className="text-sm text-[#525252]">{t('public:impact.errorDesc')}</p>
          <Button variant="outline" size="sm" onClick={fetchImpact}>
            <RefreshCw size={14} strokeWidth={1.5} />
            <span>{t('common:actions.retry')}</span>
          </Button>
        </Card>
      )}

      {/* Honest Zero State */}
      {!loading && !error && impact && impact.isZeroState && (
        <Card className="p-8 sm:p-10 bg-white border border-neutral-900/10 space-y-6">
          <div className="max-w-2xl space-y-2.5">
            <HeartHandshake className="w-8 h-8 text-[#0F766E]" strokeWidth={1.5} />
            <h2 className="text-2xl font-medium text-[#171717]">
              {t('public:impact.zeroTitle')}
            </h2>
            <p className="text-sm sm:text-base text-[#525252] leading-relaxed">
              {t('public:impact.zeroDesc')}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/register">
              <Button variant="primary" size="md">
                <span>{t('public:impact.zeroCtaRegister')}</span>
                <ArrowRight size={15} strokeWidth={1.5} />
              </Button>
            </Link>
            <Link to="/for-ngos">
              <Button variant="outline" size="md">
                {t('public:impact.zeroCtaNgo')}
              </Button>
            </Link>
            <Link to="/verify">
              <Button variant="outline" size="md">
                {t('public:impact.zeroCtaVerify')}
              </Button>
            </Link>
          </div>
        </Card>
      )}

      {/* Non-Zero Real Aggregates */}
      {!loading && !error && impact && !impact.isZeroState && (
        <>
          {/* Primary Hero Metrics */}
          <section aria-labelledby="impact-primary-heading" className="space-y-4">
            <h2 id="impact-primary-heading" className="sr-only">
              {t('public:impact.primarySectionTitle')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <CountUpMetricCard
                label={t('public:impact.metricHandovers')}
                value={impact.completedHandovers}
                description={t('public:impact.metricHandoversNote')}
              />
              <CountUpMetricCard
                label={t('public:impact.metricUnitsTransferred')}
                value={impact.medicinesTransferredUnits}
                badgeText={t('public:impact.donorDeclaredBadge')}
                description={t('public:impact.metricUnitsTransferredNote')}
              />
              <CountUpMetricCard
                label={t('public:impact.metricVerifiedOrgs')}
                value={impact.verifiedOrganizations}
                description={t('public:impact.metricVerifiedOrgsNote')}
              />
              <CountUpMetricCard
                label={t('public:impact.metricCitiesCovered')}
                value={impact.citiesCovered}
                description={t('public:impact.metricCitiesCoveredNote', {
                  min: impact.thresholds?.minCityContributors || 3,
                })}
              />
            </div>

            {/* Secondary Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <CountUpMetricCard
                label={t('public:impact.metricVerifications')}
                value={impact.pharmacistVerifications}
                description={t('public:impact.metricVerificationsNote')}
              />
              <Card className="p-5 flex flex-col justify-between gap-2.5 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] font-normal text-[#525252] leading-snug">
                    {t('public:impact.metricAvgDays')}
                  </p>
                  <Clock size={16} strokeWidth={1.5} className="text-[#525252] shrink-0" />
                </div>
                {impact.averageDaysSubmitToHandover === null ? (
                  <p className="text-sm font-medium text-[#525252]">
                    {t('public:impact.metricAvgDaysInsufficient', {
                      min: impact.thresholds?.minHandoversForAvgDays || 5,
                    })}
                  </p>
                ) : (
                  <p className="text-[30px] font-medium text-[#171717] leading-none tabular-nums tracking-[-0.01em]">
                    {t('public:impact.daysValue', {
                      days: impact.averageDaysSubmitToHandover,
                    })}
                  </p>
                )}
                <p className="text-xs font-normal text-[#525252] leading-relaxed">
                  {t('public:impact.metricAvgDaysNote')}
                </p>
              </Card>
              <CountUpMetricCard
                label={t('public:impact.metricDispensed')}
                value={impact.unitsDispensedReportedByOrganizations}
                badgeText={t('public:impact.selfReportedBadge')}
                description={t('public:impact.metricDispensedNote')}
              />
              <CountUpMetricCard
                label={t('public:impact.metricDisposals')}
                value={impact.disposalsSelfDeclared}
                badgeText={t('public:impact.selfDeclaredBadge')}
                description={t('public:impact.metricDisposalsNote')}
              />
            </div>
          </section>

          {/* Safety Rigor Section */}
          <section aria-labelledby="impact-safety-heading">
            <Card className="p-6 sm:p-7 border-[#0F766E]/20 bg-[#F0FDFA]/60 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-white border border-[#0F766E]/20 text-[#0F766E] shrink-0">
                    <ShieldCheck size={22} strokeWidth={1.5} />
                  </div>
                  <div className="space-y-1">
                    <h2
                      id="impact-safety-heading"
                      className="text-lg sm:text-xl font-medium text-[#171717]"
                    >
                      {t('public:impact.safetyStoppedHeading', {
                        count: Number(impact.itemsSafetyScreenedOut || 0).toLocaleString('en-IN'),
                      })}
                    </h2>
                    <p className="text-sm text-[#525252]">
                      {t('public:impact.safetyStoppedSub')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="rounded-xl bg-white border border-neutral-900/8 p-4">
                  <p className="text-xs text-[#525252]">{t('public:impact.safetyAuto')}</p>
                  <p className="text-xl font-medium text-[#171717] mt-1 tabular-nums">
                    {Number(impact.safetyBreakdown?.autoScreening || 0).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-neutral-900/8 p-4">
                  <p className="text-xs text-[#525252]">{t('public:impact.safetyPharmacist')}</p>
                  <p className="text-xl font-medium text-[#171717] mt-1 tabular-nums">
                    {Number(impact.safetyBreakdown?.pharmacist || 0).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-neutral-900/8 p-4">
                  <p className="text-xs text-[#525252]">{t('public:impact.safetyReceipt')}</p>
                  <p className="text-xl font-medium text-[#171717] mt-1 tabular-nums">
                    {Number(impact.safetyBreakdown?.receiptRejection || 0).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
            </Card>
          </section>

          {/* Monthly Activity Chart */}
          <section aria-labelledby="impact-chart-heading" className="space-y-4">
            <Card className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BarChart3 size={18} strokeWidth={1.5} className="text-[#0F766E]" />
                  <h2
                    id="impact-chart-heading"
                    className="text-lg font-medium text-[#171717]"
                  >
                    {t('public:impact.chartHeading')}
                  </h2>
                </div>
                <p className="text-xs text-[#525252]">{t('public:impact.chartSubtitleIst')}</p>
              </div>

              {Array.isArray(impact.monthly) && impact.monthly.length > 0 ? (
                <div className="h-80 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={impact.monthly}
                      margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E5E5" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#525252' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#525252' }} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: 12,
                          borderColor: '#E5E5E5',
                          fontSize: 12,
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        dataKey="completedHandovers"
                        name={t('public:impact.seriesHandovers')}
                        fill="#0F766E"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="pharmacistVerifications"
                        name={t('public:impact.seriesVerifications')}
                        fill="#0D9488"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="itemsSafetyScreenedOut"
                        name={t('public:impact.seriesScreenedOut')}
                        fill="#D97706"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-[#525252] py-8 text-center">
                  {t('public:impact.noMonthlyData')}
                </p>
              )}
            </Card>
          </section>
        </>
      )}

      {/* How We Count Methodology Accordion */}
      <section aria-labelledby="impact-methodology-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="impact-methodology-heading" className="text-xl font-medium text-[#171717]">
            {t('public:impact.methodologyHeading')}
          </h2>
          <p className="text-sm text-[#525252]">{t('public:impact.methodologySub')}</p>
        </div>

        <Accordion items={accordionItems} />
      </section>

      {/* Footer Timestamp Disclosure */}
      {impact?.generatedAt && (
        <p className="text-xs text-[#525252] border-t border-neutral-900/8 pt-4">
          {t('public:impact.generatedAtNote', {
            timestamp: formatDateIST(impact.generatedAt),
          })}
        </p>
      )}
    </div>
  );
}
