import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ShieldAlert,
  Search,
  Download,
  Eye,
} from 'lucide-react';
import auditApi from '../../api/audit.api';
import { formatDateTimeIST } from '../../utils/format';
import Spinner from '../../components/ui/Spinner';
import Drawer from '../../components/ui/Drawer';
import usePageMeta from '../../hooks/usePageMeta';

const AUDIT_ACTIONS = [
  'USER_SUSPENDED',
  'USER_REACTIVATED',
  'USER_BLOCKED',
  'REPORT_GENERATED',
  'STORAGE_MIGRATED',
  'ORIGIN_CHECK_FAILED',
  'LOGIN_FAILED',
  'EXPIRY_JOB_RUN',
];

export default function AdminAuditPage() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:audit.pageTitle'), noIndex: true });
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Filters
  const [actionFilter, setActionFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [exporting, setExporting] = useState(false);

  // Detail Drawer
  const [selectedLog, setSelectedLog] = useState(null);

  const loadAuditLogs = async () => {
    try {
      setLoading(true);
      const params = {
        page,
        limit: 15,
        action: actionFilter || undefined,
        search: searchTerm.trim() || undefined,
      };

      const res = await auditApi.getAuditLogs(params);
      setLogs(res.data.logs || []);
      setTotal(res.data.total || 0);
      setTotalPages(res.data.totalPages || 1);
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAuditLogs();
  }, [page, actionFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    loadAuditLogs();
  };

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      await auditApi.exportAuditCsv({
        action: actionFilter || undefined,
      });
    } catch (err) {
      console.error('Failed to export audit CSV:', err);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-primary-700" />
              <span>{t('admin:audit.title')}</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {t('admin:audit.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              onClick={handleExportCsv}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition disabled:opacity-50"
            >
              {exporting ? <Spinner size="sm" /> : <Download className="w-3.5 h-3.5" />}
              <span>{t('admin:audit.exportCsv')}</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('admin:audit.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-teal-500 focus:bg-white"
            />
          </form>

          <select
            aria-label={t('admin:audit.filterAria')}
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 outline-none"
          >
            <option value="">{t('admin:audit.allActions')}</option>
            {AUDIT_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {t(`admin:audit.actionOptions.${action}`)}
              </option>
            ))}
          </select>
        </div>

        {i18n.language !== 'en' && (
          <p className="mt-3 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            {t('common:banners.receiptEnglishNote')}
          </p>
        )}
      </div>

      {/* Audit Log Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('admin:audit.table.regionAria')}>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100  text-xs">
              <tr>
                <th className="py-3 px-4">{t('admin:audit.table.action')}</th>
                <th className="py-3 px-4">{t('admin:audit.table.actor')}</th>
                <th className="py-3 px-4">{t('admin:audit.table.maskedIp')}</th>
                <th className="py-3 px-4">{t('admin:audit.table.timestampIst')}</th>
                <th className="py-3 px-4 text-right">{t('admin:audit.table.payload')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {loading ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 font-sans">
                    <Spinner size="md" />
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-text-muted font-sans">
                    {t('admin:audit.table.empty')}
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log._id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3 px-4 font-semibold text-slate-900 font-sans">
                      <span className="px-2 py-0.5 bg-slate-100 rounded text-xs">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 font-sans">
                      <div>{log.userId?.email || log.actorType || t('admin:audit.table.systemFallback')}</div>
                      {log.userId?.role && (
                        <span className="text-xs text-text-muted capitalize">
                          {t(`common:roles.${log.userId.role}`, { defaultValue: log.userId.role })}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-500 text-xs">
                      {log.ip || t('admin:audit.table.notAvailable')}
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-sans">
                      {formatDateTimeIST(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right font-sans">
                      <button
                        onClick={() => setSelectedLog(log)}
                        className="p-1.5 text-text-muted hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
                        title={t('admin:audit.table.viewMetadataTitle')}
                        aria-label={t('admin:audit.table.viewMetadataTitle')}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              {t('admin:audit.pagination.summary', { page, totalPages, total })}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                className="px-3 py-1.5 border border-slate-200 rounded-lg disabled:opacity-40"
              >
                {t('admin:audit.pagination.previous')}
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
                className="px-3 py-1.5 border border-slate-200 rounded-lg disabled:opacity-40"
              >
                {t('admin:audit.pagination.next')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Metadata Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={t('admin:audit.drawer.title')}
      >
        {selectedLog && (
          <div className="space-y-4 text-xs font-sans">
            <div>
              <span className="text-text-muted block text-xs">{t('admin:audit.drawer.actionLabel')}</span>
              <span className="font-semibold text-slate-900 text-sm">{selectedLog.action}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-text-muted block text-xs">{t('admin:audit.drawer.actorTypeLabel')}</span>
                <span className="font-semibold text-slate-700 capitalize">{selectedLog.actorType || t('admin:audit.table.systemFallback')}</span>
              </div>
              <div>
                <span className="text-text-muted block text-xs">{t('admin:audit.drawer.originIpLabel')}</span>
                <span className="font-mono text-slate-700">{selectedLog.ip || t('admin:audit.table.notAvailable')}</span>
              </div>
            </div>

            <div>
              <span className="text-text-muted block text-xs">{t('admin:audit.drawer.recordedTimestampLabel')}</span>
              <span className="text-slate-700">{formatDateTimeIST(selectedLog.createdAt)}</span>
            </div>

            <div>
              <span className="text-text-muted block text-xs mb-1">{t('admin:audit.drawer.metadataPayloadLabel')}</span>
              <pre className="bg-slate-900 text-slate-200 p-3 rounded-xl overflow-x-auto text-xs font-mono leading-relaxed">
                {JSON.stringify(selectedLog.meta || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
