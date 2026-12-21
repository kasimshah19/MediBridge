import DonationTimeline from '../../components/common/DonationTimeline';
import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Package,
  Clock,
  MapPin,
  Calendar,
  AlertOctagon,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  AlertCircle,
  ArrowLeft,
  Ban,
  Eye,
  Camera,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  HelpCircle,
  FileText,
  UploadCloud,
  Send,
  Check,
  HeartHandshake,
  Building2,
  QrCode,
  Download,
  Printer,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import Modal from '../../components/ui/Modal';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityChip from '../../components/common/PriorityChip';
import ExpiryCountdown from '../../components/common/ExpiryCountdown';
import Lightbox from '../../components/ui/Lightbox';
import HandoverDetailsDrawer from '../../components/matching/HandoverDetailsDrawer';
import QrCodeCard from '../../components/common/QrCodeCard';
import CustodyTimeline from '../../components/custody/CustodyTimeline';
import {
  getDonationById,
  cancelDonation,
  getItemPhotoBlob,
  uploadItemPhoto,
  respondToClarification,
  submitItemAppeal,
} from '../../api/donation.api';
import { downloadLabelsPdf } from '../../api/qr.api';
import { getDonationCustody } from '../../api/custody.api';
import { getNearbyOrganizations } from '../../api/geo.api';
import PreviewSwitch from '../../components/maps/PreviewSwitch';
import MapViewSwitch from '../../components/maps/MapViewSwitch';
import RadiusSelector from '../../components/matching/RadiusSelector';
import DistanceBadge from '../../components/matching/DistanceBadge';
import SelectedNgoDrawer from '../../components/matching/SelectedNgoDrawer';
import ExpiringSoonRoutingCard from '../../components/matching/ExpiringSoonRoutingCard';
import OrgRatingBadge from '../../components/safety/OrgRatingBadge';
import ReportProblemButton from '../../components/safety/ReportProblemButton';
import SafeDisposalCard from '../../components/disposal/SafeDisposalCard';
import usePublicConfig from '../../hooks/usePublicConfig';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';

function ItemClarificationForm({ donationId, item, onSubmitted }) {
  const { t } = useTranslation(['donor', 'common']);
  const [message, setMessage] = useState('');
  const [batchNumber, setBatchNumber] = useState(item.batchNumber || '');
  const [storageHistory, setStorageHistory] = useState('');
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const requestedTypes = item.verification?.requestedTypes || [];
  const needsBatch = requestedTypes.includes('batch_number_correction');
  const needsStorage = requestedTypes.includes('storage_history');
  const needsPhoto = requestedTypes.some((req) => req.includes('photo'));

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      setUploadingPhotos(true);
      for (const file of files) {
        await uploadItemPhoto(donationId, item._id, file);
        toast.success(t('detail.clarification.uploadedToast', { name: file.name }));
      }
      onSubmitted();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('detail.clarification.uploadError')));
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!message.trim() || message.trim().length < 5) {
      toast.error(t('detail.clarification.minError'));
      return;
    }
    try {
      setSubmitting(true);
      const payload = {
        message: message.trim(),
      };
      if (batchNumber && batchNumber.trim() && batchNumber !== item.batchNumber) {
        payload.batchNumber = batchNumber.trim().toUpperCase();
      }
      if (storageHistory && storageHistory.trim()) {
        payload.storageHistory = storageHistory.trim();
      }
      await respondToClarification(donationId, item._id, payload);
      toast.success(t('detail.clarification.successToast'));
      onSubmitted();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('detail.clarification.submitError')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-4 rounded-2xl bg-amber-500/10 border-2 border-amber-300 space-y-3 mt-3"
    >
      <div className="flex items-center gap-2">
        <HelpCircle size={16} className="text-amber-700" />
        <h4 className="text-xs font-heading font-semibold text-amber-950">
          {t('detail.clarification.title')}
        </h4>
      </div>

      <div>
        <label className="block text-xs font-semibold text-amber-900 mb-1">
          {t('detail.clarification.responseLabel')} <span className="text-rose-500">*</span>
        </label>
        <textarea
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t('detail.clarification.placeholder')}
          maxLength={500}
          className="w-full text-xs p-2.5 rounded-xl bg-white border border-amber-300 outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
          required
        />
        <div className="flex justify-between text-xs text-amber-800/80 mt-0.5">
          <span>{t('detail.clarification.minChars')}</span>
          <span>{t('detail.clarification.charCount', { count: message.length })}</span>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-amber-900 mb-1">
          {t('detail.clarification.batchLabel')}{' '}
          {needsBatch && <span className="text-amber-700 font-normal">{t('detail.clarification.correctionRequested')}</span>}
        </label>
        <input
          type="text"
          value={batchNumber}
          onChange={(e) => setBatchNumber(e.target.value)}
          placeholder={t('detail.clarification.batchPlaceholder')}
          className="w-full text-xs px-3 py-2 rounded-xl bg-white border border-amber-300 outline-none focus:border-amber-600 font-mono"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-amber-900 mb-1">
          {t('detail.clarification.storageLabel')}{' '}
          {needsStorage && <span className="text-amber-700 font-normal">{t('detail.clarification.requestedTag')}</span>}
        </label>
        <input
          type="text"
          value={storageHistory}
          onChange={(e) => setStorageHistory(e.target.value)}
          placeholder={t('detail.clarification.storagePlaceholder')}
          maxLength={300}
          className="w-full text-xs px-3 py-2 rounded-xl bg-white border border-amber-300 outline-none focus:border-amber-600"
        />
      </div>

      {/* Upload Additional Photos */}
      <div>
        <label className="block text-xs font-semibold text-amber-900 mb-1">
          {t('detail.clarification.uploadPhotosLabel')}{' '}
          {needsPhoto && <span className="text-amber-700 font-normal">{t('detail.clarification.requestedByPharm')}</span>}
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 hover:bg-amber-50 text-xs font-semibold shadow-xs">
            <UploadCloud size={14} className="text-amber-700" />
            <span>
              {uploadingPhotos ? t('detail.clarification.uploading') : t('detail.clarification.choosePhotos')}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={uploadingPhotos}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
          <span className="text-xs text-amber-800/80">{t('detail.clarification.fileFormats')}</span>
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={submitting || uploadingPhotos || message.trim().length < 5}
          className="bg-amber-600 hover:bg-amber-700 font-semibold text-xs"
        >
          {submitting ? (
            t('detail.clarification.submitting')
          ) : (
            <>
              <Send size={12} className="mr-1.5" />
              <span>{t('detail.clarification.submitBtn')}</span>
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

function ItemAppealBox({ donationId, item, onSubmitted }) {
  const { t } = useTranslation(['donor', 'common']);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const existingAppeal = item.appeal || null;
  const eligible = Boolean(item.appealEligibility?.eligible);

  if (existingAppeal) {
    const statusStyle =
      existingAppeal.status === 'reapproval_eligible'
        ? 'bg-teal-50 border-teal-200 text-teal-900'
        : existingAppeal.status === 'closed_ineligible'
        ? 'bg-slate-50 border-slate-200 text-slate-800'
        : 'bg-amber-50 border-amber-200 text-amber-900';

    return (
      <div className={`mt-2 p-3 rounded-xl border text-xs space-y-1 ${statusStyle}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-semibold">
            {t('detail.appeal.statusLabel', {
              status: t(`detail.appeal.statuses.${existingAppeal.status}`, {
                defaultValue: existingAppeal.status.replace(/_/g, ' '),
              }),
            })}
          </span>
        </div>
        <p className="opacity-90">{existingAppeal.reason}</p>
        {existingAppeal.adminNote && (
          <p className="pt-1 font-medium">
            {t('detail.appeal.adminNote', { note: existingAppeal.adminNote })}
          </p>
        )}
      </div>
    );
  }

  if (!eligible) {
    return null;
  }

  const handleAppealSubmit = async (e) => {
    e.preventDefault();
    if (reason.trim().length < 20) {
      toast.error(t('detail.appeal.minLengthError'));
      return;
    }
    try {
      setSubmitting(true);
      await submitItemAppeal(donationId, item._id, { reason: reason.trim() });
      toast.success(t('detail.appeal.submittedToast'));
      setOpen(false);
      setReason('');
      onSubmitted();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('detail.appeal.submitError')));
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) {
    return (
      <div className="pt-1">
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => setOpen(true)}
          className="border-amber-300 text-amber-800 hover:bg-amber-50 text-xs"
        >
          {t('detail.appeal.requestBtn')}
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleAppealSubmit}
      className="mt-2 p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2 text-xs"
    >
      <label className="block font-semibold text-amber-950">
        {t('detail.appeal.reasonLabel')}
      </label>
      <textarea
        rows={3}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={t('detail.appeal.placeholder')}
        maxLength={1000}
        required
        className="w-full text-xs p-2.5 rounded-xl bg-white border border-amber-300 outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-amber-800">
          {t('detail.appeal.policyHint')}
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setOpen(false)}
          >
            {t('common:actions.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="xs"
            isLoading={submitting}
          >
            {t('detail.appeal.submitBtn')}
          </Button>
        </div>
      </div>
    </form>
  );
}

export default function DonationDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation(['donor', 'common']);
  const intlLocale = getIntlLocale(i18n.language);

  usePageMeta({ title: t('detail.pageTitle') });

  const [donation, setDonation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [photoBlobMap, setPhotoBlobMap] = useState({});

  // Cancel modal state
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Handover drawer state
  const [handoverClaimId, setHandoverClaimId] = useState(null);
  const [handoverDrawerOpen, setHandoverDrawerOpen] = useState(false);

  // Lightbox preview state
  const [lightboxState, setLightboxState] = useState({ isOpen: false, src: '', title: '' });

  // Phase 7: Custody & Labels state
  const [downloadingLabels, setDownloadingLabels] = useState(false);
  const [custodyTrace, setCustodyTrace] = useState(null);
  const [loadingCustody, setLoadingCustody] = useState(false);

  // Inline "Find a nearby organization" panel state
  const { config } = usePublicConfig();
  const configuredRadii = Array.isArray(config?.geoRadiiKm) ? config.geoRadiiKm : [];
  const defaultNearbyRadius = config?.defaultRadiusKm ?? 10;
  const maxNearbyRadius =
    configuredRadii.length > 0 ? Math.max(...configuredRadii) : (config?.maxRadiusKm || 500);
  const [showNearbyPanel, setShowNearbyPanel] = useState(false);
  const [selectedNearbyRadius, setSelectedNearbyRadius] = useState(null);
  const nearbyRadius = selectedNearbyRadius ?? defaultNearbyRadius;
  const setNearbyRadius = setSelectedNearbyRadius;
  const [nearbyOrgs, setNearbyOrgs] = useState([]);
  const [nearestNearbyOrg, setNearestNearbyOrg] = useState(null);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [selectedNearbyOrgId, setSelectedNearbyOrgId] = useState(null);
  const [selectedNearbyOrg, setSelectedNearbyOrg] = useState(null);
  const [nearbyDrawerOpen, setNearbyDrawerOpen] = useState(false);
  const [prefillMedicineIds, setPrefillMedicineIds] = useState(null);
  const [openOfferDirectly, setOpenOfferDirectly] = useState(false);

  const fetchDetails = async () => {
    try {
      setLoading(true);
      const res = await getDonationById(id);
      const don = res.data;
      setDonation(don);

      // Fetch blobs for all photos across items
      don?.items?.forEach((item) => {
        item.photos?.forEach((photo) => {
          getItemPhotoBlob(don._id, item._id, photo._id)
            .then((blobUrl) => {
              setPhotoBlobMap((prev) => ({ ...prev, [photo._id]: blobUrl }));
            })
            .catch(() => {});
        });
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('detail.loadError')));
      navigate('/donor/donations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetails();
  }, [id]);

  useEffect(() => {
    if (donation?._id) {
      setLoadingCustody(true);
      getDonationCustody(donation._id)
        .then((res) => {
          if (res?.success) setCustodyTrace(res.data);
        })
        .catch(() => {})
        .finally(() => setLoadingCustody(false));
    }
  }, [donation?._id]);

  const coordinates = donation?.location?.coordinates || [72.8777, 19.076];
  const position = [coordinates[1], coordinates[0]]; // [lat, lng]

  useEffect(() => {
    if (!showNearbyPanel || donation?.status !== 'approved') return undefined;
    let active = true;
    const fetchOrgs = async () => {
      setLoadingNearby(true);
      try {
        const res = await getNearbyOrganizations({
          lat: position[0],
          lng: position[1],
          radiusKm: nearbyRadius,
          limit: 50,
        });
        if (active) {
          const list = Array.isArray(res.data) ? res.data : res.data?.organizations || [];
          setNearbyOrgs(list);
          setNearestNearbyOrg(res.data?.nearestOrganization || null);
        }
      } catch {
        if (active) {
          setNearbyOrgs([]);
          setNearestNearbyOrg(null);
        }
      } finally {
        if (active) setLoadingNearby(false);
      }
    };
    fetchOrgs();
    return () => {
      active = false;
    };
  }, [showNearbyPanel, nearbyRadius, donation?.status, position[0], position[1]]);

  const handleDownloadLabels = async () => {
    try {
      setDownloadingLabels(true);
      const blob = await downloadLabelsPdf(donation._id);
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `labels-${donation.donationCode || donation._id}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(t('detail.labelsDownloadedToast'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('detail.labelsError')));
    } finally {
      setDownloadingLabels(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelReason.trim() || cancelReason.trim().length < 5) {
      toast.error(t('detail.cancelMinError'));
      return;
    }

    try {
      setCancelling(true);
      await cancelDonation(donation._id, cancelReason.trim());
      toast.success(t('detail.cancelSuccess'));
      setCancelModalOpen(false);
      fetchDetails();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('detail.cancelError')));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8">
        <Spinner size="lg" />
        <p className="text-xs text-text-muted mt-2 font-medium">{t('detail.loading')}</p>
      </div>
    );
  }

  if (!donation) return null;

  const cancellableStatuses = ['submitted', 'under_verification', 'more_info_required'];
  const canCancel = cancellableStatuses.includes(donation.status);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Top Breadcrumb & Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to="/donor/donations"
            className="text-xs text-text-muted hover:text-teal-700 transition-colors flex items-center gap-1 mb-1.5"
          >
            <ArrowLeft size={13} />
            <span>{t('detail.backToMyDonations')}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-heading font-medium text-text-heading font-mono">
              {donation.donationCode || t('detail.draftTitleFallback')}
            </h1>
            <StatusBadge status={donation.status} />
          </div>
          {donation.submittedAt && !Number.isNaN(new Date(donation.submittedAt).getTime()) && (
            <p className="text-xs text-text-muted mt-1">
              {t('detail.submittedOn', {
                date: new Date(donation.submittedAt).toLocaleDateString(intlLocale),
              })}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {['approved', 'matched', 'handed_over', 'completed'].includes(donation.status) && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadLabels}
              disabled={downloadingLabels}
              className="text-xs text-teal-700 border-teal-200 hover:bg-teal-50"
            >
              <Printer size={13} className="mr-1.5" />
              <span>{downloadingLabels ? t('detail.generatingLabels') : t('detail.downloadLabels')}</span>
            </Button>
          )}

          {donation.status === 'draft' && (
            <Link to={`/donor/donate/${donation._id}`}>
              <Button variant="primary" size="sm" className="text-xs font-semibold">
                {t('detail.continueDraft')}
              </Button>
            </Link>
          )}

          {canCancel && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelModalOpen(true)}
              className="text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
            >
              <Ban size={13} className="mr-1" />
              <span>{t('detail.cancelDonation')}</span>
            </Button>
          )}

          <ReportProblemButton
            targetType="donation"
            targetId={donation._id}
            defaultCategory="other"
            size="sm"
            variant="outline"
          />
        </div>
      </div>

      <DonationTimeline donation={donation} />

      {['submitted', 'under_verification', 'more_info_required'].includes(donation.status) && (
        <div className="rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 px-4 py-3 text-xs text-[#115E59] space-y-1">
          <p>
            <strong className="font-medium">{t('detail.whatHappensNextTitle')}</strong>{' '}
            {t('detail.whatHappensNextBody')}
          </p>
          <p className="text-[11px] text-[#115E59]/80">
            {t('detail.whatHappensNextSub')}
          </p>
        </div>
      )}

      {/* Main Grid: Details + Items vs. Status Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column (8 cols): Items list & Pickup */}
        <div className="lg:col-span-8 space-y-6">
          {/* Phase 6: Matched State Banner */}
          {(donation.status === 'matched' ||
            (donation.claims && donation.claims.some((c) => c.status === 'accepted'))) && (
            <div className="bg-emerald-50 border border-emerald-200/90 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-100/80 flex items-center justify-center text-emerald-700 shrink-0">
                  <HeartHandshake className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-emerald-950">
                    {t('detail.matchedTitle')}
                  </h3>
                  <p className="text-xs text-emerald-800 mt-0.5 leading-relaxed">
                    {t('detail.matchedDesc')}
                  </p>
                </div>
              </div>
              {donation.claims?.find((c) => c.status === 'accepted') && (
                <Button
                  size="sm"
                  variant="primary"
                  className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold flex items-center gap-1.5 shrink-0"
                  onClick={() => {
                    const acceptedClaim = donation.claims.find((c) => c.status === 'accepted');
                    if (acceptedClaim) {
                      setHandoverClaimId(acceptedClaim._id);
                      setHandoverDrawerOpen(true);
                    }
                  }}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{t('detail.viewHandoverDetails')}</span>
                </Button>
              )}
            </div>
          )}

          {/* Phase 6: Approved for Matching Banner & Find Nearby Organization Panel */}
          {donation.status === 'approved' && (
            <div className="bg-teal-50 border border-teal-200/80 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center text-teal-700 shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-teal-950">
                      {t('detail.readyTitle')}
                    </h3>
                    <p className="text-xs text-teal-800 mt-0.5 leading-relaxed">
                      {t('detail.readyDesc')}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="bg-white border-teal-300 text-teal-800 hover:bg-teal-50 font-semibold"
                    onClick={() => setShowNearbyPanel((prev) => !prev)}
                  >
                    {showNearbyPanel ? t('detail.hideNearbyMap') : t('detail.findNearbyOrg')}
                  </Button>
                  <Link to="/donor/nearby">
                    <Button size="sm" variant="primary" className="bg-primary-700 hover:bg-primary-800 font-semibold">
                      {t('detail.openFullExplorer')}
                    </Button>
                  </Link>
                </div>
              </div>

              {showNearbyPanel && (
                <div className="pt-3 border-t border-teal-200/70 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-teal-900">
                      {t('detail.showingOrgsNear', { count: nearbyOrgs.length })}
                    </span>
                    <RadiusSelector value={nearbyRadius} onChange={setNearbyRadius} />
                  </div>

                  {loadingNearby ? (
                    <div className="h-64 rounded-2xl bg-white/80 border border-teal-200/70 flex items-center justify-center">
                      <Spinner size="md" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                      <div className="lg:col-span-7">
                        <MapViewSwitch
                          origin={{ lat: position[0], lng: position[1] }}
                          originLabel={t('detail.donationPickupPin')}
                          radiusKm={nearbyRadius}
                          markers={nearbyOrgs.map((org) => ({
                            id: org._id,
                            lat: org.location?.coordinates?.[1],
                            lng: org.location?.coordinates?.[0],
                            label: org.name,
                            sublabel: `${org.type?.replace(/_/g, ' ') || t('detail.ngoFallback')} • ${org.city}`,
                            type: 'organization',
                            data: org,
                          }))}
                          selectedId={selectedNearbyOrgId}
                          onSelectMarker={(m) => {
                            if (!m) {
                              setSelectedNearbyOrgId(null);
                              setNearbyDrawerOpen(false);
                              return;
                            }
                            const orgObj = m.data || nearbyOrgs.find((o) => o._id === m.id);
                            setSelectedNearbyOrgId(m.id);
                            if (orgObj) {
                              setSelectedNearbyOrg(orgObj);
                              setNearbyDrawerOpen(true);
                            }
                          }}
                          height="h-64 sm:h-72"
                          ariaLabel={t('detail.nearbyMapAria')}
                          renderPopupContent={(marker) => (
                            <div className="space-y-1 text-xs">
                              <p className="font-semibold text-slate-900">{marker.data.name}</p>
                              <p className="text-[11px] text-slate-600">
                                {marker.data.city}, {marker.data.state}
                              </p>
                              {marker.data.distanceKm !== undefined && (
                                <p className="text-[11px] font-medium text-[#0F766E]">
                                  {t('detail.kmAway', { km: marker.data.distanceKm.toFixed(1) })}
                                </p>
                              )}
                            </div>
                          )}
                        />
                      </div>

                      <div className="lg:col-span-5 space-y-2 max-h-72 overflow-y-auto pr-1">
                        {nearbyOrgs.length === 0 ? (
                          (() => {
                            const coveringRadius =
                              nearestNearbyOrg && configuredRadii.length > 0
                                ? configuredRadii.find(
                                    (r) => Number(r) >= Number(nearestNearbyOrg.distanceKm)
                                  ) || maxNearbyRadius
                                : null;
                            return (
                              <div className="p-4 rounded-xl bg-white border border-teal-200/60 text-xs text-slate-600 space-y-2.5">
                                <p className="font-medium text-slate-800">
                                  {t('detail.noOrgsWithin', { radius: nearbyRadius })}
                                </p>
                                {nearestNearbyOrg ? (
                                  <>
                                    <p>
                                      {t('detail.nearestOrgDesc', {
                                        name: nearestNearbyOrg.name,
                                        city: nearestNearbyOrg.city,
                                        km: nearestNearbyOrg.distanceKm,
                                      })}
                                    </p>
                                    {coveringRadius && Number(coveringRadius) > Number(nearbyRadius) && (
                                      <Button
                                        type="button"
                                        size="xs"
                                        variant="primary"
                                        onClick={() => setNearbyRadius(coveringRadius)}
                                      >
                                        {t('detail.searchRadius', { radius: coveringRadius })}
                                      </Button>
                                    )}
                                  </>
                                ) : (
                                  <p>
                                    {t('detail.noOrgsMax', { max: maxNearbyRadius })}
                                  </p>
                                )}
                              </div>
                            );
                          })()
                        ) : (
                          nearbyOrgs.slice(0, 6).map((org) => (
                            <div
                              key={org._id}
                              onClick={() => {
                                setSelectedNearbyOrgId(org._id);
                                setSelectedNearbyOrg(org);
                                setNearbyDrawerOpen(true);
                              }}
                              className={`p-3 rounded-xl bg-white cursor-pointer transition border ${
                                String(selectedNearbyOrgId) === String(org._id)
                                  ? 'border-[#0F766E] ring-1 ring-[#0F766E]/20'
                                  : 'border-slate-200 hover:border-teal-300'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900 truncate">{org.name}</span>
                                <DistanceBadge distanceKm={org.distanceKm} />
                              </div>
                              <p className="text-[11px] text-slate-500 capitalize mt-0.5">
                                {org.type?.replace(/_/g, ' ')} • {org.city}
                              </p>
                              <OrgRatingBadge
                                ratingSummary={org.ratingSummary}
                                className="mt-1.5"
                              />
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {donation.status === 'approved' && (
            <ExpiringSoonRoutingCard
              donation={donation}
              onOfferOrganization={(org, prefillIds) => {
                setSelectedNearbyOrgId(org._id);
                setSelectedNearbyOrg(org);
                setPrefillMedicineIds(prefillIds);
                setOpenOfferDirectly(true);
                setNearbyDrawerOpen(true);
              }}
            />
          )}

          <SafeDisposalCard donation={donation} onDisposed={fetchDetails} />

          {/* Medicines List */}
          <Card className="p-6 bg-white border border-slate-200 shadow-soft space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Package size={17} className="text-teal-700" />
                <h3 className="text-sm font-heading font-semibold text-text-heading">
                  {t('detail.donatedMedicinesTitle', { count: donation.items?.length || 0 })}
                </h3>
              </div>
            </div>

            <div className="space-y-4">
              {donation.items?.map((item, idx) => {
                const isPassed = item.screening?.status === 'passed';
                const isRejected = item.screening?.status === 'rejected';

                return (
                  <div
                    key={item._id || idx}
                    className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-3 text-xs"
                  >
                    {/* Header item */}
                    <div className="flex flex-col sm:flex-row sm:justify-between items-start gap-3 min-w-0">
                      <div className="min-w-0 w-full">
                        <div className="flex flex-wrap items-center gap-2 min-w-0 break-words">
                          <span className="font-semibold text-sm text-text-heading">{item.name}</span>
                          {item.medicineId && (
                            <span className="font-mono text-xs font-semibold break-all max-w-full text-teal-800 bg-teal-100/60 px-2 py-0.5 rounded-full">
                              {item.medicineId}
                            </span>
                          )}
                        </div>
                        {item.genericName && (
                          <p className="text-xs text-text-muted italic">{item.genericName}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <PriorityChip
                          priority={item.priority || item.effectivePriority}
                          isExpired={item.isExpired}
                          size="sm"
                        />
                        <StatusBadge status={item.status} size="xs" />
                      </div>
                    </div>

                    {/* Metadata chips */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-text-muted">
                      <div>
                        <span className="block text-xs font-semibold text-text-muted">
                          {t('detail.batchNo')}
                        </span>
                        <span className="font-mono font-semibold text-slate-700 break-all">{item.batchNumber}</span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold text-text-muted">
                          {t('detail.expiryShelfLife')}
                        </span>
                        <div className="flex flex-col gap-1 mt-0.5">
                          <span className="font-medium text-slate-700">
                            {new Date(item.expiryDate).toLocaleDateString(intlLocale, {
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                          <ExpiryCountdown
                            daysLeft={item.daysLeft}
                            expiryLabel={item.expiryLabel}
                            isExpired={item.isExpired}
                            compact
                          />
                        </div>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold text-text-muted">
                          {t('detail.quantity')}
                        </span>
                        <span className="font-medium text-slate-700">
                          {item.quantity} {item.unit}
                        </span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold text-text-muted">
                          {t('detail.condition')}
                        </span>
                        <span className="capitalize font-medium text-slate-700">
                          {item.packagingCondition?.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>

                    {/* Expired state notice */}
                    {(item.isExpired || item.status === 'expired') && (
                      <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                        <AlertCircle size={14} className="text-slate-500 shrink-0" />
                        <span>{t('detail.expiredNotice')}</span>
                      </div>
                    )}

                    {/* Screening Results if present */}
                    {item.screening?.status && item.screening.status !== 'not_checked' && (
                      <div
                        className={`p-3 rounded-xl border text-xs ${
                          isPassed
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                            : 'bg-rose-50/70 border-rose-200 text-rose-800'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold mb-1">
                          {isPassed ? (
                            <>
                              <CheckCircle2 size={13} className="text-emerald-700" />
                              <span>{t('detail.screeningPassed')}</span>
                            </>
                          ) : (
                            <>
                              <AlertOctagon size={13} className="text-rose-600" />
                              <span>{t('detail.screeningFailed')}</span>
                            </>
                          )}
                        </div>

                        {isRejected && item.screening.reasons && (
                          <ul className="list-disc pl-4 space-y-0.5 text-xs">
                            {item.screening.reasons.map((r, rIdx) => (
                              <li key={rIdx}>{r.message}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {/* Pharmacist Verification Block */}
                    {item.verification && (
                      <div
                        className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
                          item.verification.latestDecision === 'approved'
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                            : item.verification.latestDecision === 'rejected'
                            ? 'bg-rose-50/70 border-rose-200 text-rose-950'
                            : 'bg-amber-50/80 border-amber-300 text-amber-950'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 font-semibold">
                            {item.verification.latestDecision === 'approved' && (
                              <>
                                <CheckCircle2 size={15} className="text-emerald-700" />
                                <span>{t('detail.verifiedApproved')}</span>
                              </>
                            )}
                            {item.verification.latestDecision === 'rejected' && (
                              <>
                                <XCircle size={15} className="text-rose-600" />
                                <span>
                                  {t('detail.verificationRejected', {
                                    reason:
                                      item.verification.reasonLabel || item.verification.reasonCode,
                                  })}
                                </span>
                              </>
                            )}
                            {item.verification.latestDecision === 'more_info_required' && (
                              <>
                                <HelpCircle size={15} className="text-amber-700" />
                                <span>
                                  {t('detail.clarificationRound', { round: item.verification.round })}
                                </span>
                              </>
                            )}
                          </div>

                          <span className="text-xs font-semibold opacity-75">
                            {item.verification.pharmacist?.firstName && (
                              <span>
                                {t('detail.byPharm', { name: item.verification.pharmacist.firstName })}
                              </span>
                            )}
                            {new Date(item.verification.decidedAt).toLocaleDateString(intlLocale, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                        </div>

                        {item.verification.reason && (
                          <p className="text-xs leading-relaxed opacity-90 pl-5">
                            <strong>{t('detail.notesLabel')}</strong> {item.verification.reason}
                          </p>
                        )}

                        {item.verification.latestDecision === 'more_info_required' && (
                          <div className="pl-5 space-y-2">
                            {item.verification.question && (
                              <div className="p-2.5 rounded-xl bg-white/80 border border-amber-200 text-xs">
                                <span className="font-semibold text-amber-900 block mb-0.5">
                                  {t('detail.pharmacistQuestion')}
                                </span>
                                <p className="text-amber-950 font-medium">{item.verification.question}</p>
                              </div>
                            )}

                            {item.verification.requestedTypes && item.verification.requestedTypes.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <span className="text-xs font-semibold text-amber-800">
                                  {t('detail.requestedItems')}
                                </span>
                                {item.verification.requestedTypes.map((reqType) => (
                                  <span
                                    key={reqType}
                                    className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-200/70 text-amber-900 capitalize"
                                  >
                                    {reqType.replace(/_/g, ' ')}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {item.verification.latestDecision === 'rejected' && (
                          <div className="pl-5 pt-1 space-y-2">
                            <p className="text-xs text-rose-800 leading-relaxed">
                              {t('detail.rejectedGuidance')}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link to="/donor/donate">
                                <Button
                                  variant="outline"
                                  size="xs"
                                  className="border-rose-300 text-rose-700 hover:bg-rose-100/50 text-xs"
                                >
                                  {t('detail.donateAnother')}
                                </Button>
                              </Link>
                            </div>
                            <ItemAppealBox
                              donationId={donation._id}
                              item={item}
                              onSubmitted={fetchDetails}
                            />
                          </div>
                        )}

                        {item.verification.latestDecision === 'approved' && item.verification.checksPassedCount > 0 && (
                          <div className="pl-5 flex items-center gap-1.5 text-xs text-emerald-800 font-medium">
                            <ShieldCheck size={13} className="text-emerald-700" />
                            <span>
                              {t('detail.safetyPointsVerified', {
                                count: item.verification.checksPassedCount,
                              })}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Clarification Response Form if item needs response */}
                    {item.status === 'more_info_required' && (
                      <ItemClarificationForm
                        donationId={donation._id}
                        item={item}
                        onSubmitted={fetchDetails}
                      />
                    )}

                    {/* Photos Gallery */}
                    {item.photos && item.photos.length > 0 && (
                      <div className="pt-2">
                        <p className="text-xs font-semibold  text-text-muted mb-1.5 flex items-center gap-1">
                          <Camera size={11} />
                          <span>{t('detail.verificationPhotos', { count: item.photos.length })}</span>
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {item.photos.map((p) => {
                            const blobUrl = photoBlobMap[p._id];
                            return (
                              <div
                                key={p._id}
                                onClick={() =>
                                  blobUrl &&
                                  setLightboxState({
                                    isOpen: true,
                                    src: blobUrl,
                                    title: `${item.name} (${p.originalName})`,
                                  })
                                }
                                className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-white cursor-pointer hover:opacity-90 transition-opacity flex items-center justify-center shadow-xs"
                              >
                                {blobUrl ? (
                                  <img
                                    src={blobUrl}
                                    alt={p.originalName}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Spinner size="xs" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Phase 7: Verified Package QR Codes & Labels */}
          {donation.items?.some(
            (it) => it.medicineId && ['approved', 'matched', 'handed_over', 'completed'].includes(it.status)
          ) && (
            <Card className="p-6 bg-white border border-teal-100 shadow-soft space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 flex items-center justify-center text-teal-700 shrink-0">
                    <QrCode size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-heading font-semibold text-text-heading">
                      {t('detail.qrTitle')}
                    </h3>
                    <p className="text-xs text-text-muted">
                      {t('detail.qrDesc')}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={handleDownloadLabels}
                  disabled={downloadingLabels}
                  className="bg-primary-700 hover:bg-primary-800 text-xs shrink-0 font-semibold"
                >
                  <Printer size={13} className="mr-1.5" />
                  <span>{downloadingLabels ? t('detail.generatingShort') : t('detail.printAllLabels')}</span>
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-1">
                {donation.items
                  .filter(
                    (it) => it.medicineId && ['approved', 'matched', 'handed_over', 'completed'].includes(it.status)
                  )
                  .map((it) => (
                    <QrCodeCard key={it.medicineId || it._id} medicine={it} />
                  ))}
              </div>
            </Card>
          )}

          {/* Phase 7: Cryptographic Chain of Custody */}
          {custodyTrace?.medicines?.length > 0 && (
            <Card className="p-6 bg-white border border-slate-200 shadow-soft space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                    <ShieldCheck size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-heading font-semibold text-text-heading">
                      {t('detail.custodyTitle')}
                    </h3>
                    <p className="text-xs text-text-muted">
                      {t('detail.custodyDesc')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-6 pt-2">
                {custodyTrace.medicines.map((med) => (
                  <div key={med.medicineId} className="space-y-3">
                    <div className="flex items-center justify-between bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      <span className="font-mono text-xs font-semibold text-slate-800">
                        {med.medicineCode || med.medicineId}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">
                        {t('detail.ledgerEvents', { count: med.events?.length || 0 })}
                      </span>
                    </div>
                    <CustodyTimeline
                      events={med.events || []}
                      chainValid={med.valid}
                      medicineId={med.medicineId}
                    />
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Pickup Address & Location Preview */}
          <Card className="p-6 bg-white border border-slate-200 shadow-soft space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <MapPin size={17} className="text-teal-700" />
              <h3 className="text-sm font-heading font-semibold text-text-heading">
                {t('detail.pickupTitle')}
              </h3>
            </div>

            <div className="text-xs space-y-1">
              <p className="font-semibold text-text-heading">
                {donation.pickupAddress?.line1}
              </p>
              {donation.pickupAddress?.area && (
                <p className="text-text-muted">
                  {t('detail.areaVillage', { area: donation.pickupAddress.area })}
                </p>
              )}
              <p className="text-text-muted">
                {[
                  donation.pickupAddress?.city,
                  donation.pickupAddress?.district
                    ? t('detail.districtSuffix', { district: donation.pickupAddress.district })
                    : '',
                  donation.pickupAddress?.state,
                ]
                  .filter(Boolean)
                  .join(', ')}{' '}
                {donation.pickupAddress?.pincode ? `- ${donation.pickupAddress.pincode}` : ''}
              </p>
              <p className="text-text-muted pt-1">
                {t('detail.contactLabel')}{' '}
                <strong className="text-text-heading">{donation.contactPhone}</strong>
                {donation.preferredTimeSlot && (
                  <span>{t('detail.preferredTime', { slot: donation.preferredTimeSlot })}</span>
                )}
              </p>
              {donation.notes && (
                <p className="text-text-muted italic pt-1">
                  {t('detail.notesPrefix', { notes: donation.notes })}
                </p>
              )}
            </div>

            <PreviewSwitch
              value={{ lat: position[0], lng: position[1] }}
              height="h-52"
              title={t('detail.pickupPreviewTitle')}
            />
          </Card>
        </div>

        {/* Right Column (4 cols): Real Status History Timeline */}
        <div className="lg:col-span-4 space-y-6">
          <Card className="p-6 bg-white border border-slate-200 shadow-soft">
            <h3 className="text-sm font-heading font-semibold text-text-heading pb-3 border-b border-slate-100 mb-4 flex items-center gap-2">
              <Clock size={16} className="text-teal-700" />
              <span>{t('detail.statusHistoryTitle')}</span>
            </h3>

            {donation.status === 'more_info_required' && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-300 text-xs text-amber-950 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                  <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                  <span>{t('detail.actionNeeded')}</span>
                </div>
                <p className="text-xs leading-relaxed text-amber-900/90">
                  {t('detail.actionNeededDesc')}
                </p>
              </div>
            )}

            <div className="space-y-4 relative before:absolute before:left-3 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {donation.statusHistory?.map((entry, idx) => (
                <div key={idx} className="relative pl-7 text-xs">
                  <span className="absolute left-1.5 top-1 -translate-x-1/2 w-3 h-3 rounded-full bg-primary-700 border-2 border-white shadow-xs" />
                  <p className="font-semibold text-text-heading capitalize">
                    {t(`common:statuses.${entry.status}`, {
                      defaultValue: entry.status?.replace(/_/g, ' '),
                    })}
                  </p>
                  {entry.note && (
                    <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                      {entry.note}
                    </p>
                  )}
                  <p className="text-xs text-text-muted mt-1">
                    {new Date(entry.at).toLocaleString(intlLocale, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              ))}
            </div>

            {donation.cancelReason && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                <p className="font-semibold">{t('detail.cancellationReason')}</p>
                <p className="text-xs mt-0.5">{donation.cancelReason}</p>
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Cancel Donation Modal */}
      <Modal
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title={t('detail.cancelModalTitle')}
      >
        <div className="space-y-4 text-xs text-text-body">
          <p>{t('detail.cancelModalDesc')}</p>

          <div>
            <label className="block text-xs font-semibold text-text-heading mb-1.5">
              {t('detail.cancelReasonLabel')} <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              placeholder={t('detail.cancelPlaceholder')}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-slate-200 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelModalOpen(false)}
              disabled={cancelling}
            >
              {t('detail.keepDonation')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCancel}
              disabled={cancelling}
              className="bg-rose-600 hover:bg-rose-700 font-semibold"
            >
              {cancelling ? t('detail.cancelling') : t('detail.confirmCancellation')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Full-size Photo Lightbox */}
      <Lightbox
        isOpen={lightboxState.isOpen}
        onClose={() => setLightboxState({ isOpen: false, src: '', title: '' })}
        src={lightboxState.src}
        title={lightboxState.title}
      />

      {/* Handover Details Drawer */}
      <HandoverDetailsDrawer
        isOpen={handoverDrawerOpen}
        onClose={() => setHandoverDrawerOpen(false)}
        claimId={handoverClaimId}
        userRole="donor"
        pickupCoordinates={{ lat: position[0], lng: position[1] }}
      />

      {/* Selected NGO Drawer + Offer Flow + Next-Steps Stepper */}
      <SelectedNgoDrawer
        isOpen={nearbyDrawerOpen}
        onClose={() => {
          setNearbyDrawerOpen(false);
          setOpenOfferDirectly(false);
          setPrefillMedicineIds(null);
        }}
        organization={selectedNearbyOrg}
        fixedDonation={donation}
        initialSelectedMedicineIds={prefillMedicineIds}
        initialOpenModal={openOfferDirectly}
        onOfferSuccess={() => fetchDetails()}
      />
    </div>
  );
}

