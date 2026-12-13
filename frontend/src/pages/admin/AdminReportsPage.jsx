import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Download,
  Calendar,
  FileSpreadsheet,
  Shield,
  Package,
  Pill,
  Truck,
  Clock,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import reportApi from '../../api/report.api';
import usePageMeta from '../../hooks/usePageMeta';
import Spinner from '../../components/ui/Spinner';
import { getApiErrorMessage } from '../../utils/apiError';

const REPORTS = [
  {
    id: 'platform-summary',
    icon: FileText,
    formats: ['pdf'],
    badge: 'Executive',
    badgeColor: 'bg-sky-100 text-sky-800',
  },
  {
    id: 'donations',
    icon: Package,
    formats: ['pdf', 'csv'],
    badge: 'Operational',
    badgeColor: 'bg-teal-100 text-teal-800',
  },
  {
    id: 'verifications',
    icon: Pill,
    formats: ['pdf', 'csv'],
    badge: 'Clinical',
    badgeColor: 'bg-indigo-100 text-indigo-800',
  },
  {
    id: 'handovers',
    icon: Truck,
    formats: ['pdf', 'csv'],
    badge: 'Custody',
    badgeColor: 'bg-amber-100 text-amber-800',
  },
  {
    id: 'expiry',
    icon: Clock,
    formats: ['pdf', 'csv'],
    badge: 'Inventory',
    badgeColor: 'bg-rose-100 text-rose-800',
  },
  {
    id: 'audit',
    icon: Shield,
    formats: ['csv'],
    badge: 'Compliance',
    badgeColor: 'bg-slate-100 text-slate-800',
  },
];

export default function AdminReportsPage() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:reports.pageTitle'), noIndex: true });
  const [dateRange, setDateRange] = useState({
    from: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    to: new Date().toISOString().slice(0, 10),
  });

  const [downloading, setDownloading] = useState({});
  const [statusMessage, setStatusMessage] = useState(null);

  const handleDownload = async (type, format) => {
    const key = `${type}-${format}`;
    try {
      setDownloading((prev) => ({ ...prev, [key]: true }));
      setStatusMessage(null);

      const res = await reportApi.downloadReport(type, {
        format,
        from: dateRange.from,
        to: dateRange.to,
      });

      setStatusMessage({
        type: 'success',
        text: t('admin:reports.downloadStatus.success', { filename: res.filename }),
      });
    } catch (err) {
      console.error('Failed to download report:', err);
      setStatusMessage({
        type: 'error',
        text: getApiErrorMessage(err, t('admin:reports.downloadStatus.failed')),
      });
    } finally {
      setDownloading((prev) => ({ ...prev, [key]: false }));
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-6 h-6 text-primary-700" />
              <span>{t('admin:reports.title')}</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {t('admin:reports.subtitle')}
            </p>
          </div>

          {/* Date Selector */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs w-full md:w-auto">
            <Calendar className="w-4 h-4 text-text-muted shrink-0" />
            <input
              type="date"
              aria-label={t('admin:reports.dateRange.fromAria')}
              value={dateRange.from}
              onChange={(e) => setDateRange((r) => ({ ...r, from: e.target.value }))}
              className="bg-transparent text-slate-700 outline-none"
            />
            <span className="text-text-muted font-medium">{t('admin:reports.dateRange.toSeparator')}</span>
            <input
              type="date"
              aria-label={t('admin:reports.dateRange.toAria')}
              value={dateRange.to}
              onChange={(e) => setDateRange((r) => ({ ...r, to: e.target.value }))}
              className="bg-transparent text-slate-700 outline-none"
            />
          </div>
        </div>
      </div>

      {i18n.language !== 'en' && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900">
          {t('common:banners.receiptEnglishNote')}
        </div>
      )}

      {statusMessage && (
        <div
          className={`p-4 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Report Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {REPORTS.map((rep) => {
          const IconComponent = rep.icon;
          return (
            <div
              key={rep.id}
              className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 flex flex-col justify-between hover:shadow-md transition"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
                    <IconComponent className="w-5 h-5 text-primary-700" />
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold  ${rep.badgeColor}`}>
                    {t(`admin:reports.badges.${rep.badge}`, { defaultValue: rep.badge })}
                  </span>
                </div>

                <h2 className="text-base font-semibold text-slate-900 mb-1.5">{t(`admin:reports.cards.${rep.id}.title`)}</h2>
                <p className="text-xs text-slate-600 leading-relaxed mb-6">{t(`admin:reports.cards.${rep.id}.description`)}</p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-4 border-t border-slate-100">
                {rep.formats.includes('pdf') && (
                  <button
                    onClick={() => handleDownload(rep.id, 'pdf')}
                    disabled={downloading[`${rep.id}-pdf`]}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition disabled:opacity-50"
                  >
                    {downloading[`${rep.id}-pdf`] ? (
                      <Spinner size="sm" />
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>{t('admin:reports.pdfReport')}</span>
                      </>
                    )}
                  </button>
                )}

                {rep.formats.includes('csv') && (
                  <button
                    onClick={() => handleDownload(rep.id, 'csv')}
                    disabled={downloading[`${rep.id}-csv`]}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition disabled:opacity-50"
                  >
                    {downloading[`${rep.id}-csv`] ? (
                      <Spinner size="sm" />
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>{t('admin:reports.csvExport')}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Policy and Safety Notice */}
      <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-500 space-y-1">
        <div className="font-semibold text-slate-700">{t('admin:reports.limitsTitle')}</div>
        <div>{t('admin:reports.limitsBullet1')}</div>
        <div>{t('admin:reports.limitsBullet2')}</div>
        <div>{t('admin:reports.limitsBullet3')}</div>
      </div>
    </div>
  );
}
