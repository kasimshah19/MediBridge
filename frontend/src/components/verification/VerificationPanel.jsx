import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  Info,
  Clock,
  Sparkles,
} from 'lucide-react';
import ChecklistToggle, { CHECKLIST_ITEMS } from './ChecklistToggle';
import ConfirmDialog from '../ui/ConfirmDialog';
import Button from '../ui/Button';
import { submitMedicineDecision } from '../../api/verification.api';
import { getApiErrorMessage } from '../../utils/apiError';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

const REJECTION_REASON_CODES = [
  'PACKAGING_COMPROMISED',
  'BATCH_UNVERIFIABLE',
  'EXPIRY_INVALID_OR_UNREADABLE',
  'STORAGE_UNRELIABLE',
  'SUSPECTED_COUNTERFEIT_OR_TAMPERED',
  'POLICY_INELIGIBLE',
  'OTHER',
];

const MORE_INFO_TYPE_VALUES = [
  'clearer_batch_photo',
  'clearer_expiry_photo',
  'packaging_photos',
  'storage_details',
  'source_details',
  'other',
];

export default function VerificationPanel({
  item,
  isClaimedByMe = false,
  onDecisionSuccess,
  className = '',
}) {
  const { t } = useTranslation('pharmacist');
  const isOnline = useOnlineStatus();
  const [decision, setDecision] = useState(null); // 'approved' | 'rejected' | 'more_info_requested'
  const [checklist, setChecklist] = useState({
    packagingIntact: false,
    batchReadable: false,
    expiryValid: false,
    storageReliable: false,
    authenticityEstablished: false,
    policyEligible: false,
  });

  const [reasonCode, setReasonCode] = useState('');
  const [reason, setReason] = useState('');
  const [requestedTypes, setRequestedTypes] = useState([]);
  const [question, setQuestion] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [serverError, setServerError] = useState(null);

  // Reset form when active item changes
  useEffect(() => {
    setDecision(null);
    setChecklist({
      packagingIntact: false,
      batchReadable: false,
      expiryValid: false,
      storageReliable: false,
      authenticityEstablished: false,
      policyEligible: false,
    });
    setReasonCode('');
    setReason('');
    setRequestedTypes([]);
    setQuestion('');
    setServerError(null);
  }, [item?._id]);

  if (!item) {
    return (
      <div className="p-8 rounded-2xl border border-slate-200 bg-white text-center text-slate-500 space-y-2">
        <ShieldCheck size={32} className="mx-auto text-slate-300" />
        <p className="font-semibold text-slate-700">{t('verification.panel.noItemSelected')}</p>
        <p className="text-xs text-text-muted">
          {t('verification.panel.noItemSelectedDesc')}
        </p>
      </div>
    );
  }

  const allChecksPassed = CHECKLIST_ITEMS.every((c) => Boolean(checklist[c.key]));

  // Validation rules for submit enablement
  const canSubmitApprove = decision === 'approved' && allChecksPassed;
  const canSubmitReject =
    decision === 'rejected' &&
    Boolean(reasonCode) &&
    reason.trim().length >= 10 &&
    reason.trim().length <= 500;
  const canSubmitMoreInfo =
    decision === 'more_info_requested' &&
    requestedTypes.length > 0 &&
    question.trim().length >= 10 &&
    question.trim().length <= 500;

  const isFormValid = canSubmitApprove || canSubmitReject || canSubmitMoreInfo;

  const handleToggleRequestType = (typeVal) => {
    setRequestedTypes((prev) =>
      prev.includes(typeVal) ? prev.filter((t) => t !== typeVal) : [...prev, typeVal]
    );
  };

  const handleSubmitConfirm = async () => {
    setServerError(null);
    setIsSubmitting(true);

    try {
      const payload = {
        decision,
        checklist,
        reasonCode: decision === 'rejected' ? reasonCode : null,
        reason: decision === 'rejected' ? reason.trim() : null,
        requestedTypes: decision === 'more_info_requested' ? requestedTypes : [],
        question: decision === 'more_info_requested' ? question.trim() : null,
      };

      const res = await submitMedicineDecision(item._id, payload);
      setShowConfirmModal(false);
      if (onDecisionSuccess) {
        onDecisionSuccess(res.data);
      }
    } catch (err) {
      console.error('Decision submission error:', err);
      const msg = getApiErrorMessage(err, t('verification.panel.submitErrorFallback'));
      setServerError(msg);
      setShowConfirmModal(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={`bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-5 ${className}`}
    >
      {/* Header */}
      <div className="border-b border-slate-100 pb-4">
        <span className="text-xs font-semibold  text-primary-700 block mb-0.5">
          {t('verification.panel.activeHeader')}
        </span>
        <h3 className="text-base sm:text-lg font-semibold text-slate-900 leading-snug">
          {item.name}
        </h3>
        <p className="text-xs text-slate-500 font-mono mt-0.5">
          {t('verification.itemCard.batchLabel', { batch: item.batchNumber || '—' })} •{' '}
          {t('verification.itemCard.qtyLabel')} {item.quantity} {item.unit}
        </p>
      </div>

      {serverError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertTriangle size={15} className="text-rose-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">{serverError}</div>
        </div>
      )}

      {/* Checklist Toggles */}
      <ChecklistToggle
        values={checklist}
        onChange={setChecklist}
        disabled={!isClaimedByMe}
      />

      {/* Decision Selection: 3 Cards */}
      <div className="space-y-2 pt-2 border-t border-slate-100">
        <label className="block text-xs font-semibold text-slate-700">
          {t('verification.panel.decisionLabel')}
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* 1. Approve Card */}
          <button
            type="button"
            disabled={!isClaimedByMe}
            onClick={() => setDecision('approved')}
            className={`p-3 rounded-xl border text-left transition-colors relative ${
              decision === 'approved'
                ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-200'
                : 'bg-white border-slate-200 hover:border-slate-300'
            } `}
          >
            <div className="flex items-center gap-1.5 text-emerald-700 font-semibold text-xs">
              <CheckCircle2 size={16} />
              <span>{t('verification.panel.approve')}</span>
            </div>
            <p className="text-xs text-slate-500 mt-1 leading-tight">
              {t('verification.panel.approveDesc')}
            </p>
            {!allChecksPassed && decision === 'approved' && (
              <span className="text-xs text-amber-700 font-medium block mt-1.5">
                {t('verification.panel.requires6Checks')}
              </span>
            )}
          </button>

          {/* 2. Reject Card */}
          <button
            type="button"
            disabled={!isClaimedByMe}
            onClick={() => setDecision('rejected')}
            className={`p-3 rounded-xl border text-left transition-colors ${
              decision === 'rejected'
                ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-200'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-1.5 text-rose-700 font-semibold text-xs">
              <XCircle size={16} />
              <span>{t('verification.panel.reject')}</span>
            </div>
            <p className="text-xs text-slate-500 mt-1 leading-tight">
              {t('verification.panel.rejectDesc')}
            </p>
          </button>

          {/* 3. More Info Card */}
          <button
            type="button"
            disabled={!isClaimedByMe}
            onClick={() => setDecision('more_info_requested')}
            className={`p-3 rounded-xl border text-left transition-colors ${
              decision === 'more_info_requested'
                ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-200'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-1.5 text-amber-700 font-semibold text-xs">
              <HelpCircle size={16} />
              <span>{t('verification.panel.clarification')}</span>
            </div>
            <p className="text-xs text-slate-500 mt-1 leading-tight">
              {t('verification.panel.clarificationDesc')}
            </p>
          </button>
        </div>
      </div>

      {/* Decision-Specific Input Fields */}
      {decision === 'rejected' && (
        <div className="p-4 rounded-2xl bg-rose-50/50 border border-rose-100 space-y-3 animate-fade-in text-xs">
          <div>
            <label className="block font-semibold text-rose-950 mb-1">
              {t('verification.panel.rejectionCodeLabel')} <span className="text-rose-600">*</span>
            </label>
            <select
              aria-label={t('verification.panel.rejectionCodeAria')}
              value={reasonCode}
              onChange={(e) => setReasonCode(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-rose-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            >
              <option value="">{t('verification.panel.selectReasonPlaceholder')}</option>
              {REJECTION_REASON_CODES.map((code) => (
                <option key={code} value={code}>
                  {t(`verification.panel.rejectionReasons.${code}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-rose-950">
                {t('verification.panel.clinicalNoteLabel')} <span className="text-rose-600">*</span>
              </label>
              <span className="text-xs text-text-muted">
                {t('verification.panel.charMin', { count: reason.length })}
              </span>
            </div>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('verification.panel.clinicalNotePlaceholder')}
              className="w-full p-2.5 text-xs rounded-xl border border-rose-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 resize-none"
            />
          </div>
        </div>
      )}

      {decision === 'more_info_requested' && (
        <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-100 space-y-3 animate-fade-in text-xs">
          <div>
            <label className="block font-semibold text-amber-950 mb-1.5">
              {t('verification.panel.requestedTypesLabel')} <span className="text-amber-600">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {MORE_INFO_TYPE_VALUES.map((val) => {
                const isSelectedType = requestedTypes.includes(val);
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => handleToggleRequestType(val)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                      isSelectedType
                        ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                        : 'bg-white text-slate-700 border-amber-200 hover:border-amber-300'
                    }`}
                  >
                    {t(`verification.panel.moreInfoTypes.${val}`)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-amber-950">
                {t('verification.panel.questionLabel')} <span className="text-amber-600">*</span>
              </label>
              <span className="text-xs text-text-muted">
                {t('verification.panel.charMin', { count: question.length })}
              </span>
            </div>
            <textarea
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={t('verification.panel.questionPlaceholder')}
              className="w-full p-2.5 text-xs rounded-xl border border-amber-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 resize-none"
            />
          </div>
        </div>
      )}

      {/* Submit Action */}
      <div className="pt-2">
        <Button
          type="button"
          disabled={!isOnline || !isFormValid || !isClaimedByMe || isSubmitting}
          onClick={() => setShowConfirmModal(true)}
          className={`w-full py-3 text-sm font-semibold rounded-xl text-white transition-colors shadow-sm ${
            decision === 'approved'
              ? 'bg-emerald-700 hover:bg-emerald-800'
              : decision === 'rejected'
              ? 'bg-rose-600 hover:bg-rose-700'
              : decision === 'more_info_requested'
              ? 'bg-amber-600 hover:bg-amber-700'
              : 'bg-slate-400'
          }`}
        >
          {decision === 'approved' && t('verification.panel.submitApprove')}
          {decision === 'rejected' && t('verification.panel.submitReject')}
          {decision === 'more_info_requested' && t('verification.panel.submitMoreInfo')}
          {!decision && t('verification.panel.selectDecisionPlaceholder')}
        </Button>

        {!isClaimedByMe && (
          <p className="text-xs text-text-muted text-center mt-2">
            {t('verification.panel.mustHoldClaim')}
          </p>
        )}
        {!isOnline && (
          <p className="text-xs text-amber-800 font-medium text-center mt-2" data-testid="offline-decision-note">
            {t('common:pwa.offlineActionDisabled')}
          </p>
        )}
      </div>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        onConfirm={handleSubmitConfirm}
        isLoading={isSubmitting}
        variant={
          decision === 'approved'
            ? 'success'
            : decision === 'rejected'
            ? 'danger'
            : 'warning'
        }
        title={
          decision === 'approved'
            ? t('verification.panel.confirmApproveTitle', { name: item.name })
            : decision === 'rejected'
            ? t('verification.panel.confirmRejectTitle', { name: item.name })
            : t('verification.panel.confirmMoreInfoTitle', { name: item.name })
        }
        description={
          decision === 'approved'
            ? t('verification.panel.confirmApproveDesc', { batch: item.batchNumber })
            : decision === 'rejected'
            ? t('verification.panel.confirmRejectDesc', {
                reason: reasonCode
                  ? t(`verification.panel.rejectionReasons.${reasonCode}`, { defaultValue: reasonCode })
                  : '',
              })
            : t('verification.panel.confirmMoreInfoDesc')
        }
        confirmText={
          decision === 'approved'
            ? t('verification.panel.confirmApproveBtn')
            : decision === 'rejected'
            ? t('verification.panel.confirmRejectBtn')
            : t('verification.panel.confirmMoreInfoBtn')
        }
      />
    </div>
  );
}
