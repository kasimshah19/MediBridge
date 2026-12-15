import RequestError from '../../components/ui/RequestError';
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { useSearchParams } from 'react-router-dom';
import {
  FilePlus,
  Search,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getMyRequirements,
  createRequirement,
  updateRequirement,
  closeRequirement,
  suggestRequirements,
} from '../../api/requirement.api';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import AssistHint from '../../components/ui/AssistHint';
import RequirementCard from '../../components/matching/RequirementCard';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';

const TAB_KEYS = ['open', 'fulfilled', 'all'];

const UNITS = ['strip', 'bottle', 'tube', 'vial', 'box', 'pack'];
const URGENCY_VALUES = ['routine', 'soon', 'urgent'];

// Client-side compliance keyword lists for instant feedback
const NON_COMPLIANT_KEYWORDS = [
  {
    type: 'controlled',
    words: ['morphine', 'codeine', 'fentanyl', 'tramadol', 'alprazolam', 'diazepam', 'clonazepam', 'lorazepam', 'methadone', 'ketamine'],
  },
  {
    type: 'cold_chain',
    words: ['insulin', 'vaccine', 'vaccin', 'interferon', 'erythropoietin', 'botox', 'adalimumab'],
  },
  {
    type: 'injection',
    words: ['injection', 'inj', 'infusion', 'ampoule', 'iv drip'],
  },
];

export default function NgoRequirements() {
  const { t } = useTranslation('ngo');
  usePageMeta({ title: t('requirements.pageTitle') });
  const [searchParams, setSearchParams] = useSearchParams();
  const [currentTab, setCurrentTab] = useState('open');
  const [requirements, setRequirements] = useState([]);
  const requestSequence = useRef(0);
  useEffect(() => () => { requestSequence.current += 1; }, []);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  // Create Modal State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    medicineName: '',
    genericName: '',
    quantityNeeded: 10,
    unit: 'strip',
    urgency: 'routine',
    description: '',
    neededBy: '',
  });
  const [complianceWarning, setComplianceWarning] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const { enabled: nameNormEnabled } = useFeatureEnabled('nameNormalization');
  const [reqSuggest, setReqSuggest] = useState({ names: [], didYouMean: null, canonicalSuggestion: null });
  const [reqSuggestOpen, setReqSuggestOpen] = useState(false);

  useEffect(() => {
    const q = String(formData.medicineName || '').trim();
    if (!createModalOpen || !nameNormEnabled || q.length < 2) {
      setReqSuggest({ names: [], didYouMean: null, canonicalSuggestion: null });
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      suggestRequirements(q)
        .then((res) => {
          if (!active) return;
          setReqSuggest({
            names: res?.data?.names || [],
            didYouMean: res?.data?.didYouMean || null,
            canonicalSuggestion: res?.data?.canonicalSuggestion || null,
          });
        })
        .catch(() => {
          if (active) setReqSuggest({ names: [], didYouMean: null, canonicalSuggestion: null });
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [createModalOpen, nameNormEnabled, formData.medicineName]);

  // Prefill Create Requirement modal when opened via "Create requirement from estimate"
  useEffect(() => {
    const prefillMedicine = searchParams.get('medicine');
    const prefillQty = searchParams.get('qty');
    if (prefillMedicine || prefillQty) {
      const parsedQty = Math.max(1, parseInt(prefillQty || '10', 10) || 10);
      setFormData((prev) => ({
        ...prev,
        medicineName: prefillMedicine || prev.medicineName,
        quantityNeeded: parsedQty,
      }));
      setCreateModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('medicine');
      next.delete('qty');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Edit / Close State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectedReq, setSelectedReq] = useState(null);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeReason, setCloseReason] = useState('');

  useEffect(() => {
    fetchRequirements();
  }, [currentTab]);

  const fetchRequirements = async () => {
    const request = ++requestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const res = await getMyRequirements({
        status: currentTab === 'all' ? undefined : currentTab,
      });
      if (request !== requestSequence.current) return;
      setRequirements(res.data?.requirements || []);
    } catch (err) {
      if (request !== requestSequence.current) return;
      setError(getApiErrorMessage(err, t('requirements.fetchError')));
    } finally {
      if (request === requestSequence.current) setLoading(false);
    }
  };

  // Real-time compliance check on typing
  const handleNameChange = (e) => {
    const val = e.target.value;
    setFormData((prev) => ({ ...prev, medicineName: val }));
    checkCompliance(val, formData.genericName);
  };

  const handleGenericChange = (e) => {
    const val = e.target.value;
    setFormData((prev) => ({ ...prev, genericName: val }));
    checkCompliance(formData.medicineName, val);
  };

  const checkCompliance = (medName, genName) => {
    const combined = `${medName || ''} ${genName || ''}`.toLowerCase();
    for (const group of NON_COMPLIANT_KEYWORDS) {
      for (const kw of group.words) {
        if (combined.includes(kw)) {
          setComplianceWarning(t(`requirements.compliance.${group.type}`));
          return;
        }
      }
    }
    setComplianceWarning(null);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (complianceWarning) {
      toast.error(complianceWarning);
      return;
    }

    setSubmitting(true);
    try {
      await createRequirement({
        ...formData,
        quantityNeeded: parseInt(formData.quantityNeeded, 10),
        neededBy: formData.neededBy || undefined,
      });
      toast.success(t('requirements.publishedToast'));
      setCreateModalOpen(false);
      fetchRequirements();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('requirements.postError')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (req) => {
    setSelectedReq(req);
    setFormData({
      medicineName: req.medicineName,
      genericName: req.genericName || '',
      quantityNeeded: req.quantityNeeded,
      unit: req.unit,
      urgency: req.urgency,
      description: req.description || '',
      neededBy: req.neededBy ? req.neededBy.split('T')[0] : '',
    });
    setEditModalOpen(true);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!selectedReq) return;
    setSubmitting(true);
    try {
      await updateRequirement(selectedReq._id, {
        quantityNeeded: parseInt(formData.quantityNeeded, 10),
        unit: formData.unit,
        urgency: formData.urgency,
        description: formData.description,
        neededBy: formData.neededBy || undefined,
      });
      toast.success(t('requirements.updatedToast'));
      setEditModalOpen(false);
      fetchRequirements();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('requirements.updateError')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenClose = (req) => {
    setSelectedReq(req);
    setCloseReason(t('requirements.defaultCloseReason'));
    setCloseModalOpen(true);
  };

  const handleConfirmClose = async (e) => {
    e.preventDefault();
    if (!selectedReq) return;
    setSubmitting(true);
    try {
      await closeRequirement(selectedReq._id, { reason: closeReason.trim() });
      toast.success(t('requirements.closedToast'));
      setCloseModalOpen(false);
      fetchRequirements();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('requirements.closeError')));
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = requirements.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.medicineName.toLowerCase().includes(q) ||
      (r.genericName && r.genericName.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {t('requirements.title')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {t('requirements.subtitle')}
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          className="bg-primary-700 hover:bg-primary-800 font-semibold flex items-center gap-2 self-start sm:self-auto"
          onClick={() => {
            setFormData({
              medicineName: '',
              genericName: '',
              quantityNeeded: 10,
              unit: 'strip',
              urgency: 'routine',
              description: '',
              neededBy: '',
            });
            setComplianceWarning(null);
            setCreateModalOpen(true);
          }}
        >
          <FilePlus className="w-4 h-4" />
          <span>{t('requirements.postBtn')}</span>
        </Button>
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-slate-200 pb-2">
        <div className="flex space-x-1 sm:space-x-4">
          {TAB_KEYS.map((tabKey) => (
            <button
              key={tabKey}
              onClick={() => setCurrentTab(tabKey)}
              className={`py-2 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 transition ${
                currentTab === tabKey
                  ? 'border-teal-600 text-primary-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t(`requirements.tabs.${tabKey}`)}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t('requirements.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>
      </div>

      {/* Main Grid */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-2 text-text-muted">
          <Spinner size="lg" />
          <span className="text-xs">{t('requirements.loading')}</span>
        </div>
      ) : error ? (
          <RequestError title={t('requirements.errTitle')} message={error} onRetry={fetchRequirements} />
        ) : filtered.length === 0 ? (
        <EmptyState
          icon={FilePlus}
          title={t('requirements.emptyTitle')}
          description={
            currentTab === 'open'
              ? t('requirements.emptyOpen')
              : t('requirements.emptyOther')
          }
          action={
            <Button
              size="sm"
              variant="primary"
              className="bg-primary-700 hover:bg-primary-800"
              onClick={() => setCreateModalOpen(true)}
            >
              {t('requirements.emptyAction')}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((req) => (
            <RequirementCard
              key={req._id}
              requirement={req}
              showOrg={false}
              isOwner={true}
              onEdit={handleOpenEdit}
              onClose={handleOpenClose}
            />
          ))}
        </div>
      )}

      {/* Post Requirement Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title={t('requirements.createModalTitle')}
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {complianceWarning && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-800 flex items-start gap-2.5 animate-shake">
              <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <div>
                <strong className="block font-semibold">{t('requirements.compliance.warningHeading')}</strong>
                <span>{complianceWarning}</span>
              </div>
            </div>
          )}

          <div className="relative">
            <label className="block text-xs font-semibold text-slate-700  mb-1">
              {t('requirements.medNameLabel')}
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              placeholder={t('requirements.medNamePlaceholder')}
              value={formData.medicineName}
              onFocus={() => setReqSuggestOpen(true)}
              onChange={(e) => {
                setReqSuggestOpen(true);
                handleNameChange(e);
              }}
              className="w-full text-sm border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            {nameNormEnabled && reqSuggestOpen && reqSuggest.names.length > 0 && (
              <ul
                role="listbox"
                aria-label={t('requirements.suggestedNamesAria')}
                className="mt-1 rounded-xl border border-slate-200 bg-white shadow-sm max-h-36 overflow-y-auto py-1 text-xs"
              >
                {reqSuggest.names.map((opt) => (
                  <li key={opt} role="option" aria-selected={formData.medicineName === opt}>
                    <button
                      type="button"
                      onClick={() => {
                        setFormData((prev) => ({ ...prev, medicineName: opt }));
                        checkCompliance(opt, formData.genericName);
                        setReqSuggestOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-teal-50 text-slate-800"
                    >
                      {opt}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {nameNormEnabled && (reqSuggest.canonicalSuggestion || reqSuggest.didYouMean) && (
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                {reqSuggest.canonicalSuggestion?.genericKey && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-teal-900">
                    <AssistHint
                      variant="suggestion"
                      label={t('common:assist.sameActiveIngredient', {
                        generic: reqSuggest.canonicalSuggestion.genericKey,
                      })}
                    />
                  </span>
                )}
                {reqSuggest.didYouMean?.displayName && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextName = reqSuggest.didYouMean.displayName;
                      setFormData((prev) => ({ ...prev, medicineName: nextName }));
                      checkCompliance(nextName, formData.genericName);
                      setReqSuggestOpen(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-300 px-2 py-0.5 text-amber-900 font-medium"
                  >
                    <span>{t('common:assist.didYouMean', { name: reqSuggest.didYouMean.displayName })}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1">
              {t('requirements.genericNameLabel')}
            </label>
            <input
              type="text"
              maxLength={80}
              placeholder={t('requirements.genericNamePlaceholder')}
              value={formData.genericName}
              onChange={handleGenericChange}
              className="w-full text-sm border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700  mb-1">
                {t('requirements.qtyNeededLabel')}
              </label>
              <input
                type="number"
                required
                min={1}
                max={10000}
                value={formData.quantityNeeded}
                onChange={(e) => setFormData({ ...formData, quantityNeeded: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700  mb-1">
                {t('requirements.unitLabel')}
              </label>
              <select
                aria-label={t('requirements.unitAria')}
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {t(`requirements.units.${u}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700  mb-1">
                {t('requirements.urgencyLabel')}
              </label>
              <select
                aria-label={t('requirements.urgencyAria')}
                value={formData.urgency}
                onChange={(e) => setFormData({ ...formData, urgency: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                {URGENCY_VALUES.map((val) => (
                  <option key={val} value={val}>
                    {t(`requirements.urgencies.${val}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700  mb-1">
                {t('requirements.neededByLabel')}
              </label>
              <input
                type="date"
                min={new Date().toISOString().split('T')[0]}
                value={formData.neededBy}
                onChange={(e) => setFormData({ ...formData, neededBy: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1">
              {t('requirements.descLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={500}
              placeholder={t('requirements.descPlaceholder')}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCreateModalOpen(false)}
              disabled={submitting}
            >
              {t('requirements.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitting || Boolean(complianceWarning)}
              className="bg-primary-700 hover:bg-primary-800"
            >
              {submitting ? t('requirements.publishing') : t('requirements.publishBtn')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={t('requirements.editModalTitle')}
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <p className="text-xs text-slate-600 font-semibold">{formData.medicineName}</p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700  mb-1">
                {t('requirements.qtyLabelEdit')}
              </label>
              <input
                type="number"
                required
                min={1}
                max={10000}
                value={formData.quantityNeeded}
                onChange={(e) => setFormData({ ...formData, quantityNeeded: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg p-2.5"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700  mb-1">
                {t('requirements.urgencyLabel')}
              </label>
              <select
                aria-label={t('requirements.urgencyAria')}
                value={formData.urgency}
                onChange={(e) => setFormData({ ...formData, urgency: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white"
              >
                {URGENCY_VALUES.map((val) => (
                  <option key={val} value={val}>
                    {t(`requirements.urgencies.${val}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1">
              {t('requirements.descLabelEdit')}
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditModalOpen(false)}
              disabled={submitting}
            >
              {t('requirements.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitting}
              className="bg-primary-700 hover:bg-primary-800"
            >
              {submitting ? t('requirements.saving') : t('requirements.saveBtn')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Close Modal */}
      <Modal
        isOpen={closeModalOpen}
        onClose={() => setCloseModalOpen(false)}
        title={t('requirements.closeModalTitle')}
      >
        <form onSubmit={handleConfirmClose} className="space-y-4">
          <p className="text-xs text-slate-600">
            {t('requirements.closeConfirmPrefix')} <strong>{selectedReq?.medicineName}</strong> {t('requirements.closeConfirmSuffix')}
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1">
              {t('requirements.closeReasonLabel')}
            </label>
            <input
              type="text"
              maxLength={200}
              value={closeReason}
              onChange={(e) => setCloseReason(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-lg p-2.5"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCloseModalOpen(false)}
              disabled={submitting}
            >
              {t('requirements.back')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitting}
              className="bg-rose-600 hover:bg-rose-700"
            >
              {submitting ? t('requirements.closing') : t('requirements.closeBtn')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
