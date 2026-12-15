import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Plus,
  Download,
  Search,
  Edit3,
  Power,
  AlertOctagon,
  History,
  ListChecks,
} from 'lucide-react';
import toast from 'react-hot-toast';
import PageHeader from '../../components/layout/PageHeader';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Modal from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import AssistHint from '../../components/ui/AssistHint';
import {
  getAdminNameAliases,
  getAdminUnmappedNames,
  getAdminNameAliasAudit,
  createAdminNameAlias,
  updateAdminNameAlias,
  toggleAdminNameAliasStatus,
  downloadAdminNameAliasesCsv,
} from '../../api/nameAlias.api';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import { useDebounce } from '../../hooks/useDebounce';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

const TABS = ['aliases', 'unmapped', 'audit'];

export default function AdminNamesPage() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:names.pageTitle'), noIndex: true });
  const intlLocale = getIntlLocale(i18n.language);
  const { enabled: nameNormEnabled, loaded: configLoaded } = useFeatureEnabled('nameNormalization');

  const [activeTab, setActiveTab] = useState('aliases');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState('all');

  const [aliases, setAliases] = useState([]);
  const [counts, setCounts] = useState({ all: 0, active: 0, inactive: 0 });
  const [curatedDefaultsCount, setCuratedDefaultsCount] = useState(0);
  const [unmapped, setUnmapped] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingAlias, setEditingAlias] = useState(null);
  const [formState, setFormState] = useState({
    aliasKey: '',
    canonicalKey: '',
    genericKey: '',
    displayName: '',
    note: '',
  });
  const [saving, setSaving] = useState(false);

  // Toggle status modal
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggleNote, setToggleNote] = useState('');
  const [toggling, setToggling] = useState(false);

  const loadData = useCallback(async () => {
    if (configLoaded && !nameNormEnabled) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      if (activeTab === 'aliases') {
        const res = await getAdminNameAliases({
          search: debouncedSearch || undefined,
          status: statusFilter,
          limit: 50,
        });
        setAliases(res?.data?.aliases || []);
        setCounts(res?.data?.counts || { all: 0, active: 0, inactive: 0 });
        setCuratedDefaultsCount(res?.data?.curatedDefaultsCount || 0);
      } else if (activeTab === 'unmapped') {
        const res = await getAdminUnmappedNames({ limit: 50 });
        setUnmapped(res?.data?.unmapped || []);
      } else {
        const res = await getAdminNameAliasAudit();
        setAuditLogs(res?.data?.logs || []);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, t('admin:names.errors.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [activeTab, debouncedSearch, statusFilter, configLoaded, nameNormEnabled, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = (prefill = {}) => {
    setEditingAlias(null);
    setFormState({
      aliasKey: prefill.aliasKey || '',
      canonicalKey: prefill.canonicalKey || prefill.aliasKey || '',
      genericKey: prefill.genericKey || '',
      displayName: prefill.displayName || '',
      note: '',
    });
    setFormOpen(true);
  };

  const openEditModal = (alias) => {
    setEditingAlias(alias);
    setFormState({
      aliasKey: alias.aliasKey || '',
      canonicalKey: alias.canonicalKey || '',
      genericKey: alias.genericKey || '',
      displayName: alias.displayName || '',
      note: alias.note || '',
    });
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!String(formState.note || '').trim() || String(formState.note || '').trim().length < 3) {
      toast.error(t('admin:names.errors.noteRequired'));
      return;
    }
    try {
      setSaving(true);
      if (editingAlias) {
        await updateAdminNameAlias(editingAlias._id, {
          canonicalKey: formState.canonicalKey,
          genericKey: formState.genericKey || null,
          displayName: formState.displayName,
          note: formState.note,
        });
        toast.success(t('admin:names.toastUpdated'));
      } else {
        await createAdminNameAlias({
          aliasKey: formState.aliasKey,
          canonicalKey: formState.canonicalKey || formState.aliasKey,
          genericKey: formState.genericKey || null,
          displayName: formState.displayName,
          note: formState.note,
        });
        toast.success(t('admin:names.toastCreated'));
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:names.errors.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleConfirm = async (e) => {
    e.preventDefault();
    if (!toggleTarget) return;
    if (!String(toggleNote || '').trim() || String(toggleNote || '').trim().length < 3) {
      toast.error(t('admin:names.errors.noteRequired'));
      return;
    }
    const nextStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
    try {
      setToggling(true);
      await toggleAdminNameAliasStatus(toggleTarget._id, {
        status: nextStatus,
        note: toggleNote,
      });
      toast.success(
        nextStatus === 'active' ? t('admin:names.toastEnabled') : t('admin:names.toastDisabled')
      );
      setToggleTarget(null);
      setToggleNote('');
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:names.errors.toggleFailed')));
    } finally {
      setToggling(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const blob = await downloadAdminNameAliasesCsv();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'medibridge-medicine-aliases.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(t('admin:names.toastExported'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('admin:names.errors.exportFailed')));
    } finally {
      setExporting(false);
    }
  };

  if (configLoaded && !nameNormEnabled) {
    return (
      <div className="space-y-6">
        <PageHeader title={t('admin:names.title')} subtitle={t('admin:names.subtitle')} />
        <Card className="p-8">
          <EmptyState
            icon={BookOpen}
            title={t('admin:names.disabledTitle')}
            description={t('admin:names.disabledDesc')}
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin:names.title')}
        subtitle={t('admin:names.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              loading={exporting}
              className="gap-1.5"
            >
              <Download size={14} />
              <span>{t('admin:names.actions.exportCsv')}</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => openCreateModal()}
              className="gap-1.5"
            >
              <Plus size={14} />
              <span>{t('admin:names.actions.addAlias')}</span>
            </Button>
          </div>
        }
      />

      <Card className="p-4 border-teal-200 bg-teal-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <AssistHint variant="hint" label={t('admin:names.assistLabel')} />
          <p className="text-xs text-slate-600">
            {t('admin:names.curatedNotice', { count: curatedDefaultsCount })}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-700">
          <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 font-medium">
            {t('admin:names.countsActive', { count: counts.active })}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 font-medium">
            {t('admin:names.countsInactive', { count: counts.inactive })}
          </span>
        </div>
      </Card>

      {/* Tabs & Filters */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {TABS.map((tab) => {
              const Icon = tab === 'aliases' ? BookOpen : tab === 'unmapped' ? ListChecks : History;
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                    isActive
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  <Icon size={14} />
                  <span>{t(`admin:names.tabs.${tab}`)}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'aliases' && (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-56">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('admin:names.searchPlaceholder')}
                  className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 bg-white outline-none focus:border-[#0F766E]"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label={t('admin:names.statusFilterAria')}
                className="h-9 px-2.5 text-xs rounded-lg border border-slate-200 bg-white outline-none focus:border-[#0F766E]"
              >
                <option value="all">{t('admin:names.statusAll')}</option>
                <option value="active">{t('admin:names.statusActive')}</option>
                <option value="inactive">{t('admin:names.statusInactive')}</option>
              </select>
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center gap-2">
            <Spinner size="md" />
            <p className="text-xs text-slate-500">{t('admin:names.loading')}</p>
          </div>
        ) : error ? (
          <div role="alert" className="p-6 rounded-xl bg-rose-50 border border-rose-200 text-center space-y-2">
            <AlertOctagon size={20} className="mx-auto text-rose-700" />
            <p className="text-xs font-medium text-rose-900">{error}</p>
            <Button type="button" size="sm" variant="outline" onClick={loadData}>
              {t('common:actions.retry')}
            </Button>
          </div>
        ) : activeTab === 'aliases' ? (
          aliases.length === 0 ? (
            <EmptyState
              variant="inset"
              icon={BookOpen}
              title={t('admin:names.emptyAliasesTitle')}
              description={t('admin:names.emptyAliasesDesc')}
              action={
                <Button type="button" size="sm" onClick={() => openCreateModal()}>
                  {t('admin:names.actions.addAlias')}
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 pr-3">{t('admin:names.columns.aliasKey')}</th>
                    <th className="py-2.5 pr-3">{t('admin:names.columns.displayName')}</th>
                    <th className="py-2.5 pr-3">{t('admin:names.columns.genericKey')}</th>
                    <th className="py-2.5 pr-3">{t('admin:names.columns.source')}</th>
                    <th className="py-2.5 pr-3">{t('admin:names.columns.status')}</th>
                    <th className="py-2.5 pr-3">{t('admin:names.columns.note')}</th>
                    <th className="py-2.5 text-right">{t('admin:names.columns.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {aliases.map((row) => (
                    <tr key={row._id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-900">{row.aliasKey}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-800">{row.displayName}</td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-teal-800">
                        {row.genericKey || t('admin:names.none')}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">{row.source}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            row.status === 'active'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {row.status === 'active'
                            ? t('admin:names.statusActive')
                            : t('admin:names.statusInactive')}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 max-w-[200px] truncate" title={row.note}>
                        {row.note || t('admin:names.none')}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditModal(row)}
                            className="h-7 px-2 text-[11px] gap-1"
                          >
                            <Edit3 size={12} />
                            <span>{t('admin:names.actions.edit')}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setToggleTarget(row);
                              setToggleNote('');
                            }}
                            className="h-7 px-2 text-[11px] gap-1"
                          >
                            <Power size={12} />
                            <span>
                              {row.status === 'active'
                                ? t('admin:names.actions.disable')
                                : t('admin:names.actions.enable')}
                            </span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'unmapped' ? (
          unmapped.length === 0 ? (
            <EmptyState
              variant="inset"
              icon={ListChecks}
              title={t('admin:names.emptyUnmappedTitle')}
              description={t('admin:names.emptyUnmappedDesc')}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 pr-3">{t('admin:names.columns.nameKey')}</th>
                    <th className="py-2.5 pr-3">{t('admin:names.columns.sampleLabel')}</th>
                    <th className="py-2.5 pr-3">{t('admin:names.columns.totalCount')}</th>
                    <th className="py-2.5 text-right">{t('admin:names.columns.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unmapped.map((item) => (
                    <tr key={item.nameKey} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-900">{item.nameKey}</td>
                      <td className="py-2.5 pr-3 text-slate-800">{item.sampleName}</td>
                      <td className="py-2.5 pr-3 tabular-nums text-slate-700">{item.count}</td>
                      <td className="py-2.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            openCreateModal({
                              aliasKey: item.nameKey,
                              canonicalKey: item.nameKey,
                              displayName: item.sampleName,
                            })
                          }
                          className="h-7 px-2.5 text-[11px]"
                        >
                          {t('admin:names.actions.mapToGeneric')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : auditLogs.length === 0 ? (
          <EmptyState
            variant="inset"
            icon={History}
            title={t('admin:names.emptyAuditTitle')}
            description={t('admin:names.emptyAuditDesc')}
          />
        ) : (
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div
                key={log._id}
                className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-800">{log.action}</span>
                  {log.meta?.aliasKey && (
                    <span className="ml-2 font-mono text-[11px] text-teal-800">
                      {log.meta.aliasKey}
                    </span>
                  )}
                  {log.meta?.note && (
                    <p className="text-slate-600 mt-0.5">{log.meta.note}</p>
                  )}
                </div>
                <span className="text-[11px] text-slate-500">
                  {log.createdAt
                    ? new Date(log.createdAt).toLocaleString(intlLocale)
                    : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Add / Edit Modal */}
      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingAlias ? t('admin:names.modal.editTitle') : t('admin:names.modal.addTitle')}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <Input
            label={t('admin:names.modal.aliasKeyLabel')}
            value={formState.aliasKey}
            disabled={Boolean(editingAlias)}
            required
            onChange={(e) => setFormState((s) => ({ ...s, aliasKey: e.target.value }))}
            placeholder={t('admin:names.modal.aliasKeyPlaceholder')}
          />
          <Input
            label={t('admin:names.modal.canonicalKeyLabel')}
            value={formState.canonicalKey}
            required
            onChange={(e) => setFormState((s) => ({ ...s, canonicalKey: e.target.value }))}
            placeholder={t('admin:names.modal.canonicalKeyPlaceholder')}
          />
          <Input
            label={t('admin:names.modal.genericKeyLabel')}
            value={formState.genericKey}
            onChange={(e) => setFormState((s) => ({ ...s, genericKey: e.target.value }))}
            placeholder={t('admin:names.modal.genericKeyPlaceholder')}
          />
          <Input
            label={t('admin:names.modal.displayNameLabel')}
            value={formState.displayName}
            required
            onChange={(e) => setFormState((s) => ({ ...s, displayName: e.target.value }))}
            placeholder={t('admin:names.modal.displayNamePlaceholder')}
          />
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('admin:names.modal.noteLabel')}
            </label>
            <textarea
              required
              minLength={3}
              maxLength={300}
              rows={2}
              value={formState.note}
              onChange={(e) => setFormState((s) => ({ ...s, note: e.target.value }))}
              placeholder={t('admin:names.modal.notePlaceholder')}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:border-[#0F766E]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {t('common:actions.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Enable/Disable Confirmation Modal */}
      <Modal
        isOpen={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        title={t('admin:names.toggleModalTitle')}
      >
        <form onSubmit={handleToggleConfirm} className="space-y-3">
          <p className="text-xs text-slate-600">
            {t('admin:names.toggleModalDesc', { key: toggleTarget?.aliasKey || '' })}
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('admin:names.modal.noteLabel')}
            </label>
            <textarea
              required
              minLength={3}
              maxLength={300}
              rows={2}
              value={toggleNote}
              onChange={(e) => setToggleNote(e.target.value)}
              placeholder={t('admin:names.modal.notePlaceholder')}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:border-[#0F766E]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setToggleTarget(null)}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={toggling}>
              {t('common:actions.confirm')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
