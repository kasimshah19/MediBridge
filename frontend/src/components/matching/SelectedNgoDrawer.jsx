import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../../i18n';
import { getApiErrorMessage } from '../../utils/apiError';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Send,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowRight,
  Package,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Drawer from '../ui/Drawer';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import StatusBadge from '../common/StatusBadge';
import DistanceBadge from './DistanceBadge';
import ItemSelectList from './ItemSelectList';
import OfferNextStepsStepper from './OfferNextStepsStepper';
import OrgRatingBadge from '../safety/OrgRatingBadge';
import OrgResponsivenessBadge from './OrgResponsivenessBadge';
import ReportProblemButton from '../safety/ReportProblemButton';
import usePublicConfig from '../../hooks/usePublicConfig';
import { createClaim } from '../../api/claim.api';

function getUnreservedApprovedItems(donation) {
  return (donation?.items || []).filter(
    (m) => m.status === 'approved' && !m.reservation?.claimId && !m.reservation
  );
}

/**
 * Shared Selected-NGO drawer + Offer modal + Offer success screen.
 * Reused on /donor/nearby and DonationDetail's "Find a nearby organization" panel.
 */
export default function SelectedNgoDrawer({
  isOpen,
  onClose,
  organization,
  donations = [],
  donationsLoading = false,
  fixedDonation = null,
  initialSelectedMedicineIds = null,
  initialOpenModal = false,
  onOfferSuccess,
}) {
  const { t, i18n } = useTranslation('common');
  const intlLocale = getIntlLocale(i18n.language);
  const navigate = useNavigate();
  const { config } = usePublicConfig();
  const ttlHours = config?.claimResponseTtlHours;

  const candidateDonations = fixedDonation ? [fixedDonation] : donations;
  const approvedDonations = candidateDonations.filter(
    (d) => d.status === 'approved' && getUnreservedApprovedItems(d).length > 0
  );
  const latestDonation = fixedDonation || donations[0] || null;
  const hasApproved = approvedDonations.length > 0;

  // Offer modal & success state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedDonationId, setSelectedDonationId] = useState('');
  const [selectedMedicineIds, setSelectedMedicineIds] = useState([]);
  const [offerMessage, setOfferMessage] = useState('');
  const [submittingOffer, setSubmittingOffer] = useState(false);
  const [sentClaim, setSentClaim] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      setModalOpen(false);
      setSentClaim(null);
      setOfferMessage('');
      return;
    }
    if (initialOpenModal && approvedDonations.length > 0) {
      const firstApproved = approvedDonations[0];
      const available = getUnreservedApprovedItems(firstApproved);
      const availableSet = new Set(available.map((m) => String(m._id)));
      const prefilled = Array.isArray(initialSelectedMedicineIds) && initialSelectedMedicineIds.length > 0
        ? initialSelectedMedicineIds.map((id) => String(id)).filter((id) => availableSet.has(id))
        : available.map((m) => m._id);
      setSelectedDonationId(firstApproved._id);
      setSelectedMedicineIds(prefilled.length > 0 ? prefilled : available.map((m) => m._id));
      setOfferMessage('');
      setSentClaim(null);
      setModalOpen(true);
    }
  }, [isOpen, organization?._id, initialOpenModal]);

  const openOfferModal = () => {
    if (!hasApproved) return;
    const firstApproved = approvedDonations[0];
    setSelectedDonationId(firstApproved._id);
    setSelectedMedicineIds(getUnreservedApprovedItems(firstApproved).map((m) => m._id));
    setOfferMessage('');
    setSentClaim(null);
    setModalOpen(true);
  };

  const handleDonationChange = (e) => {
    const nextId = e.target.value;
    setSelectedDonationId(nextId);
    const chosen = approvedDonations.find((d) => d._id === nextId);
    setSelectedMedicineIds(chosen ? getUnreservedApprovedItems(chosen).map((m) => m._id) : []);
  };

  const activeDonation = approvedDonations.find((d) => d._id === selectedDonationId) || null;
  const activeAvailableItems = getUnreservedApprovedItems(activeDonation);

  const handleSubmitOffer = async (e) => {
    e.preventDefault();
    if (!organization?._id) return;
    if (!selectedDonationId) {
      toast.error(t('matching.selectedNgo.selectApprovedErr'));
      return;
    }
    if (selectedMedicineIds.length === 0) {
      toast.error(t('matching.selectedNgo.selectMedicineErr'));
      return;
    }

    setSubmittingOffer(true);
    try {
      const res = await createClaim({
        donationId: selectedDonationId,
        organizationId: organization._id,
        medicineIds: selectedMedicineIds,
        message: offerMessage.trim(),
      });
      const createdClaim = res?.data?.claim || res?.data || {};
      setSentClaim(createdClaim);
      toast.success(t('matching.selectedNgo.offerSentToast', { name: organization.name }));
      onOfferSuccess?.(createdClaim, organization);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('matching.selectedNgo.offerSubmitFail')));
    } finally {
      setSubmittingOffer(false);
    }
  };

  const handleFindAnother = () => {
    setSentClaim(null);
    setModalOpen(false);
    onClose?.();
  };

  const formattedDeadline = sentClaim?.expiresAt
    ? new Date(sentClaim.expiresAt).toLocaleString(intlLocale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : ttlHours
      ? t('matching.selectedNgo.withinHours', { hours: ttlHours })
      : t('matching.selectedNgo.withinWindow');

  return (
    <>
      <Drawer
        isOpen={isOpen && Boolean(organization)}
        onClose={() => {
          if (!modalOpen) onClose?.();
        }}
        title={organization?.name || t('matching.selectedNgo.defaultTitle')}
        subtitle={
          organization
            ? `${organization.type?.replace(/_/g, ' ') || t('matching.selectedNgo.ngoFallback')} • ${organization.city}, ${organization.state}`
            : ''
        }
        width="max-w-lg"
      >
        {organization && (
          <div className="space-y-5 pb-6">
            {/* Organization Summary */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200/70 flex items-center justify-center text-[#0F766E] shrink-0">
                    <Building2 size={18} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-900 truncate">
                      {organization.name}
                    </h4>
                    <p className="text-xs text-slate-500 capitalize">
                      {organization.type?.replace(/_/g, ' ') || t('matching.selectedNgo.ngoFallback')} • {organization.city},{' '}
                      {organization.state}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <OrgRatingBadge ratingSummary={organization.ratingSummary} />
                      <OrgResponsivenessBadge chipKey={organization.responsivenessChip} />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {organization.distanceKm !== undefined && (
                    <DistanceBadge distanceKm={organization.distanceKm} />
                  )}
                  <ReportProblemButton
                    targetType="organization"
                    targetId={organization._id}
                    defaultCategory="other"
                  />
                </div>
              </div>

              {organization.description && (
                <p className="text-xs text-slate-600 leading-relaxed">
                  {organization.description}
                </p>
              )}

              {Array.isArray(organization.servicesOffered) &&
                organization.servicesOffered.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {organization.servicesOffered.map((service, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium capitalize"
                      >
                        {service.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}

              {Array.isArray(organization.openRequirements) &&
                organization.openRequirements.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-600">
                      {t('matching.selectedNgo.activeRequests', {
                        count: organization.openRequirementsCount || organization.openRequirements.length,
                      })}
                    </p>
                    {organization.openRequirements.slice(0, 4).map((req) => (
                      <div
                        key={req._id}
                        className="flex items-center justify-between text-xs bg-teal-50/60 border border-teal-100 rounded-lg px-2.5 py-1.5"
                      >
                        <span className="font-medium text-slate-800">{req.medicineName}</span>
                        <span className="text-[#0F766E] font-medium">
                          {t('matching.selectedNgo.needsQty', { qty: req.quantityNeeded, unit: req.unit })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
            </div>

            {/* Primary Offer CTA & Eligibility Reason */}
            <div className="rounded-xl border border-teal-200/80 bg-[#F0FDFA] p-4 space-y-3">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={openOfferModal}
                disabled={donationsLoading || !hasApproved}
                className="w-full min-h-[44px] bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold justify-center gap-2"
              >
                <Send size={15} aria-hidden="true" />
                <span>{t('matching.selectedNgo.offerCta')}</span>
              </Button>

              {!donationsLoading && !hasApproved && (
                <div
                  role="status"
                  className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        {t('matching.selectedNgo.mustVerify')}
                      </p>
                      {latestDonation ? (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-900">
                          <span>
                            {t('matching.selectedNgo.latestDonationLabel')}{' '}
                            <strong className="font-mono">
                              {latestDonation.donationCode || t('matching.selectedNgo.draftCode')}
                            </strong>
                            :
                          </span>
                          <StatusBadge status={latestDonation.status} size="xs" />
                        </div>
                      ) : (
                        <p className="text-[11px] text-amber-900">
                          {t('matching.selectedNgo.noDonationYet')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    {latestDonation ? (
                      <Link
                        to={`/donor/donations/${latestDonation._id}`}
                        className="inline-flex items-center gap-1 font-semibold text-[#0F766E] hover:text-[#115E59] underline"
                      >
                        <span>{t('matching.selectedNgo.viewLatestDonation')}</span>
                        <ArrowRight size={13} aria-hidden="true" />
                      </Link>
                    ) : (
                      <Link
                        to="/donor/donate"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold"
                      >
                        <Package size={13} aria-hidden="true" />
                        <span>{t('matching.selectedNgo.donateMedicines')}</span>
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 6-step What Happens Next Stepper */}
            <OfferNextStepsStepper currentStep={1} />
          </div>
        )}
      </Drawer>

      {/* Offer Submission Modal & Success Screen */}
      <Modal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setSentClaim(null);
        }}
        title={
          sentClaim
            ? t('matching.selectedNgo.modalTitleSuccess')
            : organization
              ? t('matching.selectedNgo.modalTitleOffer', { name: organization.name })
              : t('matching.selectedNgo.modalTitleFallback')
        }
        maxWidth="max-w-lg"
      >
        {sentClaim ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="text-sm font-semibold text-emerald-950">
                  {t('matching.selectedNgo.sentTo', { name: organization?.name })}
                </p>
                <p className="text-emerald-900">
                  {t('matching.selectedNgo.claimCodeLabel')}{' '}
                  <strong className="font-mono bg-white px-1.5 py-0.5 rounded border border-emerald-200">
                    {sentClaim.claimCode || t('matching.selectedNgo.pendingCode')}
                  </strong>
                </p>
                <p className="text-emerald-800 inline-flex items-center gap-1.5">
                  <Clock size={12} aria-hidden="true" />
                  <span>{t('matching.selectedNgo.responseDeadline', { deadline: formattedDeadline })}</span>
                </p>
              </div>
            </div>

            <OfferNextStepsStepper currentStep={2} />

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleFindAnother}
                className="w-full sm:w-auto min-h-[44px]"
              >
                {t('matching.selectedNgo.findAnotherNgo')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setModalOpen(false);
                  onClose?.();
                  navigate('/donor/matches?tab=outgoing');
                }}
                className="w-full sm:w-auto min-h-[44px] bg-[#0F766E] hover:bg-[#115E59] font-semibold"
              >
                <span>{t('matching.selectedNgo.viewMyMatches')}</span>
                <ArrowRight size={14} className="ml-1.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitOffer} className="space-y-4">
            <p className="text-xs text-slate-600">
              {t('matching.selectedNgo.selectPrompt', { name: organization?.name })}
            </p>

            {fixedDonation ? (
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
                {t('matching.selectedNgo.donationSummary', {
                  code: fixedDonation.donationCode,
                  count: activeAvailableItems.length,
                })}
              </div>
            ) : (
              <div>
                <label
                  htmlFor="offer-donation-select"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {t('matching.selectedNgo.chooseApprovedLabel')}
                </label>
                <select
                  id="offer-donation-select"
                  aria-label={t('matching.selectedNgo.chooseApprovedAria')}
                  value={selectedDonationId}
                  onChange={handleDonationChange}
                  className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                >
                  {approvedDonations.map((d) => (
                    <option key={d._id} value={d._id}>
                      {t('matching.selectedNgo.optionLabel', {
                        code: d.donationCode,
                        city: d.pickupAddress?.city || t('matching.selectedNgo.localCityFallback'),
                        count: getUnreservedApprovedItems(d).length,
                      })}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeAvailableItems.length > 0 ? (
              <ItemSelectList
                items={activeAvailableItems}
                selectedIds={selectedMedicineIds}
                onChange={setSelectedMedicineIds}
              />
            ) : (
              <p className="text-xs text-slate-500 italic p-2 bg-slate-50 rounded">
                {t('matching.selectedNgo.noUnreservedItems')}
              </p>
            )}

            <div>
              <label
                htmlFor="offer-ngo-message"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('matching.selectedNgo.optionalNoteLabel')}
              </label>
              <textarea
                id="offer-ngo-message"
                rows={2}
                maxLength={300}
                placeholder={t('matching.selectedNgo.optionalNotePlaceholder')}
                value={offerMessage}
                onChange={(e) => setOfferMessage(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
              <span className="text-xs text-slate-400 block text-right">
                {t('matching.selectedNgo.charCount', { count: offerMessage.length })}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalOpen(false)}
                disabled={submittingOffer}
              >
                {t('matching.selectedNgo.cancel')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={submittingOffer || selectedMedicineIds.length === 0}
                className="bg-[#0F766E] hover:bg-[#115E59] font-semibold"
              >
                {submittingOffer ? t('matching.selectedNgo.sendingOffer') : t('matching.selectedNgo.sendOfferBtn')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
