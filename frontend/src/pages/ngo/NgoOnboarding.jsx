import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getIntlLocale } from '../../i18n';
import { getApiErrorMessage } from '../../utils/apiError';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useDropzone } from 'react-dropzone';
import toast from 'react-hot-toast';
import {
  MapPin,
  FileText,
  XCircle,
  AlertCircle,
  Eye,
  Trash2,
  UploadCloud,
  ArrowRight,
  ArrowLeft,
  AlertTriangle,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import Stepper from '../../components/ui/Stepper';
import Modal from '../../components/ui/Modal';
import { ClinicSetupArtwork, PendingReviewArtwork } from '../../components/illustrations/EditorialArtwork';
import LocationPickerSwitch from '../../components/maps/LocationPickerSwitch';
import PreviewSwitch from '../../components/maps/PreviewSwitch';
import {
  isValidCoord,
  isWithinIndiaBounds,
  INDIAN_STATES,
  CITY_SUGGESTIONS,
  normalizeIndianStateName,
  hasPinAddressMismatch,
} from '../../components/maps/indiaGeo';
import { useAuth } from '../../context/AuthContext';
import {
  getMyOrganization,
  createOrganization,
  updateMyOrganization,
  uploadDocument,
  deleteDocument,
  getDocumentBlob,
  submitOrganization,
} from '../../api/organization.api';

const SERVICE_IDS = [
  'general_medicine',
  'pediatrics',
  'chronic_care',
  'elderly_care',
  'maternal_health',
  'other',
];

const DOC_TYPE_IDS = [
  'registration_certificate',
  'id_proof',
  'clinic_license',
  'tax_exemption_12a_80g',
  'other',
];

export default function NgoOnboarding() {
  const { t, i18n } = useTranslation('ngo');
  const intlLocale = getIntlLocale(i18n.language);
  usePageMeta({ title: t('onboarding.pageTitle') });
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [org, setOrg] = useState(null);
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [forceEdit, setForceEdit] = useState(false);

  // Map Coordinates: { lat, lng }
  const [coords, setCoords] = useState({ lat: 19.076, lng: 72.8777 }); // Initial coordinate fallback before Step 2 confirmation
  const [pinConfirmed, setPinConfirmed] = useState(false);
  const [lastResolvedAddress, setLastResolvedAddress] = useState(null);
  const [manualAddressDirty, setManualAddressDirty] = useState(false);

  // Documents state
  const [selectedDocType, setSelectedDocType] = useState('registration_certificate');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Step 4 Consent
  const [consentGiven, setConsentGiven] = useState(false);
  const [confirmSubmitModal, setConfirmSubmitModal] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: {
      type: 'ngo',
      name: '',
      registrationNumber: '',
      contactPerson: user?.name || '',
      email: user?.email || '',
      phone: user?.phone || '',
      address: '',
      area: '',
      city: user?.city || '',
      district: user?.district || '',
      state: normalizeIndianStateName(user?.state) || user?.state || '',
      pincode: user?.pincode || '',
      description: '',
      website: '',
      servicesOffered: ['general_medicine'],
      beneficiariesPerMonth: 100,
      operatingHours: 'Monday - Saturday: 9:00 AM - 6:00 PM',
    },
  });

  const selectedType = watch('type');
  const selectedServices = watch('servicesOffered') || [];
  const descriptionValue = watch('description') || '';

  // 1. Fetch existing organization status on load
  const loadOrganization = async () => {
    setLoading(true);
    try {
      const res = await getMyOrganization();
      if (res?.success && res.data.organization) {
        const o = res.data.organization;
        setOrg(o);

        // Populate form fields
        setValue('type', o.type);
        setValue('name', o.name);
        setValue('registrationNumber', o.registrationNumber);
        setValue('contactPerson', o.contactPerson);
        setValue('email', o.email);
        setValue('phone', o.phone);
        const isPlaceholder = !o.address || o.address === 'Address Pending' || o.city === 'City Pending';
        setValue('address', isPlaceholder ? '' : o.address);
        setValue('area', isPlaceholder ? '' : o.area || '');
        setValue('city', isPlaceholder ? '' : o.city || '');
        setValue('district', isPlaceholder ? '' : o.district || '');
        setValue(
          'state',
          isPlaceholder ? '' : normalizeIndianStateName(o.state) || o.state || ''
        );
        setValue('pincode', isPlaceholder ? '' : o.pincode || '');
        setValue('description', o.description || '');
        setValue('website', o.website || '');
        setValue('servicesOffered', o.servicesOffered || []);
        setValue('beneficiariesPerMonth', o.beneficiariesPerMonth || 0);
        setValue('operatingHours', o.operatingHours || '');

        if (o.location?.coordinates && o.location.coordinates[0] !== 0) {
          setCoords({ lat: o.location.coordinates[1], lng: o.location.coordinates[0] });
          if (o.address && o.address !== 'Address Pending') {
            setPinConfirmed(true);
          }
        }

        // If verified, redirect to NGO dashboard
        if (o.verificationStatus === 'verified') {
          navigate('/ngo/dashboard', { replace: true });
        }
      }
    } catch {
      // 404 means no organization created yet, stay in Step 1
      setOrg(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrganization();
  }, []);

  const [manualFields, setManualFields] = useState({
    address: false,
    area: false,
    city: false,
    district: false,
    state: false,
    pincode: false,
  });

  const watchedAddressFields = {
    address: watch('address') || '',
    area: watch('area') || '',
    city: watch('city') || '',
    district: watch('district') || '',
    state: watch('state') || '',
    pincode: watch('pincode') || '',
  };

  const applyResolvedAddress = (parts) => {
    if (!parts) return;
    if (parts.line1 || parts.formattedAddress) {
      setValue('address', parts.line1 || parts.formattedAddress.split(',').slice(0, 3).join(',').trim(), {
        shouldValidate: true,
      });
    }
    if (parts.area !== undefined) setValue('area', parts.area || '', { shouldValidate: true });
    if (parts.city) setValue('city', parts.city, { shouldValidate: true });
    if (parts.district !== undefined) {
      setValue('district', parts.district || '', { shouldValidate: true });
    }
    if (parts.state) {
      setValue('state', normalizeIndianStateName(parts.state) || parts.state, {
        shouldValidate: true,
      });
    }
    if (parts.pincode !== undefined) setValue('pincode', parts.pincode || '', { shouldValidate: true });
  };

  const handleLocationChange = (nextCoords) => {
    if (!isValidCoord(nextCoords)) return;
    setCoords({ lat: Number(nextCoords.lat), lng: Number(nextCoords.lng) });
    setPinConfirmed(true);
  };

  const handleAddressResolved = (parts) => {
    if (!parts) return;
    setLastResolvedAddress(parts);
    const nextLine1 =
      parts.line1 || (parts.formattedAddress ? parts.formattedAddress.split(',').slice(0, 2).join(',').trim() : '');
    if (!manualFields.address && nextLine1) {
      setValue('address', nextLine1, { shouldValidate: true });
    }
    if (!manualFields.area && parts.area) {
      setValue('area', parts.area, { shouldValidate: true });
    }
    if (!manualFields.city && parts.city) {
      setValue('city', parts.city, { shouldValidate: true });
    }
    if (!manualFields.district && parts.district) {
      setValue('district', parts.district, { shouldValidate: true });
    }
    if (!manualFields.state && parts.state) {
      setValue('state', normalizeIndianStateName(parts.state) || parts.state, {
        shouldValidate: true,
      });
    }
    if (!manualFields.pincode && parts.pincode) {
      setValue('pincode', parts.pincode, { shouldValidate: true });
    }
    if (parts.city && !manualAddressDirty) {
      toast.success(t('onboarding.toasts.locationUpdated', { city: parts.city }));
    }
  };

  // Toggle services chip
  const toggleService = (id) => {
    const current = [...selectedServices];
    const index = current.indexOf(id);
    if (index > -1) {
      current.splice(index, 1);
    } else {
      current.push(id);
    }
    setValue('servicesOffered', current);
  };

  // Autosave Step 1 / Step 2
  const saveDraft = async (data) => {
    const payload = {
      ...data,
      address: data.address?.trim() || 'Address Pending',
      area: data.area?.trim() || '',
      city: data.city?.trim() || user?.city || 'City Pending',
      district: data.district?.trim() || '',
      state: normalizeIndianStateName(data.state) || data.state?.trim() || user?.state || 'State Pending',
      pincode: /^[1-9]\d{5}$/.test((data.pincode || '').trim()) ? data.pincode.trim() : '400001',
      location: {
        lat: coords.lat,
        lng: coords.lng,
      },
    };

    if (!org) {
      const res = await createOrganization(payload);
      setOrg(res.data.organization);
      toast.success(t('onboarding.toasts.draftCreated'));
      return res.data.organization;
    } else {
      const res = await updateMyOrganization(payload);
      setOrg(res.data.organization);
      toast.success(t('onboarding.toasts.draftSaved'));
      return res.data.organization;
    }
  };

  const handleNextStep = async () => {
    if (step === 1) {
      handleSubmit(async (data) => {
        try {
          await saveDraft(data);
          setStep(2);
        } catch (err) {
          toast.error(getApiErrorMessage(err, t('onboarding.toasts.saveDetailsErr')));
        }
      })();
    } else if (step === 2) {
      // Validate explicit pin confirmation & India bounding box
      if (!pinConfirmed || !isWithinIndiaBounds(coords.lat, coords.lng)) {
        toast.error(t('onboarding.toasts.pinRequired'));
        return;
      }
      handleSubmit(async (data) => {
        try {
          await saveDraft(data);
          setStep(3);
        } catch (err) {
          toast.error(getApiErrorMessage(err, t('onboarding.toasts.saveLocErr')));
        }
      })();
    } else if (step === 3) {
      // Validate mandatory documents
      const docTypes = (org?.documents || []).map((d) => d.type);
      const hasReg = docTypes.includes('registration_certificate');
      const hasId = docTypes.includes('id_proof');

      if (!hasReg || !hasId) {
        toast.error(t('onboarding.toasts.docsRequired'));
        return;
      }

      if (selectedType === 'charitable_clinic' && !docTypes.includes('clinic_license')) {
        toast.error(t('onboarding.toasts.clinicLicenseRequired'));
        return;
      }

      setStep(4);
    }
  };

  // Dropzone setup
  const onDrop = async (acceptedFiles) => {
    if (acceptedFiles.length === 0) return;
    const file = acceptedFiles[0];

    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('onboarding.toasts.fileTooLarge'));
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', selectedDocType);

    setUploadingDoc(true);
    setUploadProgress(10);
    try {
      await uploadDocument(formData, (percent) => setUploadProgress(percent));
      toast.success(t('onboarding.toasts.docUploaded'));
      // Refresh organization documents list
      const updatedOrg = await getMyOrganization();
      setOrg(updatedOrg.data.organization);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('onboarding.toasts.docUploadFail')));
    } finally {
      setUploadingDoc(false);
      setUploadProgress(0);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
    },
    maxFiles: 1,
    disabled: uploadingDoc,
  });

  const handleDeleteDoc = async (docId) => {
    try {
      await deleteDocument(docId);
      toast.success(t('onboarding.toasts.docRemoved'));
      const updatedOrg = await getMyOrganization();
      setOrg(updatedOrg.data.organization);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('onboarding.toasts.docDeleteFail')));
    }
  };

  const handleViewDoc = async (docId) => {
    try {
      const blob = await getDocumentBlob(org._id, docId);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('onboarding.toasts.docOpenFail')));
    }
  };

  // Final submit
  const handleFinalSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await submitOrganization();
      toast.success(t('onboarding.toasts.submitted'));
      setConfirmSubmitModal(false);
      setOrg(res.data.organization);
      setForceEdit(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('onboarding.toasts.submitFail')));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3">
        <Spinner size="lg" />
        <p className="text-xs text-text-muted">{t('onboarding.loadingProfile')}</p>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // STATUS PAGE (WHEN STATUS IS PENDING OR REJECTED WITHOUT FORCE-EDIT)
  // ─────────────────────────────────────────────────────────────
  if (org && (org.verificationStatus === 'pending' || (org.verificationStatus === 'rejected' && !forceEdit))) {
    const isPending = org.verificationStatus === 'pending';
    const isRejected = org.verificationStatus === 'rejected';

    return (
      <div className="max-w-2xl mx-auto py-10 space-y-8">
        <Card className="p-8 sm:p-10 space-y-6 text-center border-teal-900/10 shadow-soft">
          <div className="mx-auto flex items-center justify-center">
            {isPending ? (
              <PendingReviewArtwork />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <XCircle size={32} />
              </div>
            )}
          </div>

          <div>
            <Badge color={isPending ? 'warning' : 'danger'} className="mb-2">
              {isPending ? t('onboarding.statusPending') : t('onboarding.statusRejected')}
            </Badge>
            <h1 className="text-2xl font-semibold text-text-heading">{org.name}</h1>
            <p className="text-xs text-text-muted mt-1">{t('onboarding.regNoPrefix', { num: org.registrationNumber })}</p>
          </div>

          {isPending && (
            <p className="text-xs sm:text-sm text-text-body max-w-md mx-auto leading-relaxed">
              {t('onboarding.pendingDesc')}
            </p>
          )}

          {isRejected && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-left text-xs text-rose-900 leading-relaxed">
                <p className="font-semibold flex items-center gap-1.5 mb-1 text-rose-800">
                  <AlertCircle size={15} />
                  {t('onboarding.adminFeedback')}
                </p>
                <p>{org.verificationNote || t('onboarding.defaultFeedback')}</p>
              </div>
              <Button
                variant="primary"
                onClick={() => {
                  setForceEdit(true);
                  setStep(1);
                }}
              >
                {t('onboarding.editResubmitBtn')}
              </Button>
            </div>
          )}

          {/* Facility Map Preview */}
          {org.location?.coordinates && org.location.coordinates[0] !== 0 && (
            <div className="text-left space-y-2 pt-2">
              <h4 className="text-xs font-medium text-text-muted">{t('onboarding.registeredFacilityLoc')}</h4>
              <PreviewSwitch
                value={{
                  lat: org.location.coordinates[1],
                  lng: org.location.coordinates[0],
                }}
                height="h-44"
                title={t('onboarding.locationPreviewTitle', { name: org.name })}
              />
            </div>
          )}

          {/* Timeline */}
          <div className="border-t border-neutral-900/8 pt-6 text-left space-y-4">
            <h4 className="text-xs font-medium text-text-muted">{t('onboarding.appTimeline')}</h4>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-2 h-2 rounded-full bg-[#0F766E] mt-1.5" />
                <div className="text-xs">
                  <p className="font-medium text-[#171717]">{t('onboarding.appSubmitted')}</p>
                  <p className="text-text-muted custody-stamp">
                    {org.submittedAt ? new Date(org.submittedAt).toLocaleString(intlLocale) : t('onboarding.recently')}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div
                  className={`w-2 h-2 rounded-full mt-1.5 ${
                    isPending ? 'bg-[#D97706]' : isRejected ? 'bg-[#DC2626]' : 'bg-neutral-300'
                  }`}
                />
                <div className="text-xs">
                  <p className="font-medium text-[#171717]">
                    {isPending ? t('onboarding.underReview') : t('onboarding.reviewCompleted')}
                  </p>
                  <p className="text-text-muted custody-stamp">
                    {org.reviewHistory && org.reviewHistory.length > 0
                      ? new Date(org.reviewHistory[org.reviewHistory.length - 1].at).toLocaleString(intlLocale)
                      : t('onboarding.pendingAdminReview')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 4-STEP WIZARD (DRAFT OR REJECTED IN EDIT MODE)
  // ─────────────────────────────────────────────────────────────
  const wizardSteps = [
    { id: 1, title: t('onboarding.steps.details') },
    { id: 2, title: t('onboarding.steps.location') },
    { id: 3, title: t('onboarding.steps.documents') },
    { id: 4, title: t('onboarding.steps.review') },
  ];

  return (
    <div className="max-w-3xl mx-auto py-6 sm:py-8 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-[28px] font-medium text-[#171717] leading-[1.15]">
            {t('onboarding.wizardTitle')}
          </h1>
          <p className="text-sm text-[#525252]">
            {t('onboarding.wizardSubtitle')}
          </p>
        </div>
        {step === 1 && <div className="hidden sm:block w-32 h-24 shrink-0 onboarding-header-art"><ClinicSetupArtwork /></div>}
      </div>

      <Stepper steps={wizardSteps} currentStep={step} onStepClick={(s) => setStep(s)} />

      {/* STEP 1: ORGANIZATION DETAILS */}
      {step === 1 && (
        <Card className="p-6 sm:p-8 space-y-6">
          <div>
            <h3 className="text-lg font-medium text-[#171717]">{t('onboarding.step1Heading')}</h3>
            <p className="text-xs text-text-muted mt-0.5">{t('onboarding.step1Subheading')}</p>
          </div>

          <form className="space-y-5">
            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-2">
                {t('onboarding.orgCategoryLabel')}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setValue('type', 'ngo')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    selectedType === 'ngo'
                      ? 'border-[#0F766E] bg-[#F0FDFA]/50'
                      : 'border-neutral-900/12 hover:border-neutral-900/25'
                  }`}
                >
                  <p className="text-sm font-medium text-[#171717]">{t('onboarding.catNgoTitle')}</p>
                  <p className="text-xs text-[#525252] mt-1">
                    {t('onboarding.catNgoDesc')}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setValue('type', 'charitable_clinic')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    selectedType === 'charitable_clinic'
                      ? 'border-[#0F766E] bg-[#F0FDFA]/50'
                      : 'border-neutral-900/12 hover:border-neutral-900/25'
                  }`}
                >
                  <p className="text-sm font-medium text-[#171717]">{t('onboarding.catClinicTitle')}</p>
                  <p className="text-xs text-[#525252] mt-1">
                    {t('onboarding.catClinicDesc')}
                  </p>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={t('onboarding.orgNameLabel')}
                placeholder={t('onboarding.orgNamePlaceholder')}
                {...register('name', { required: t('onboarding.orgNameReq') })}
                error={errors.name?.message}
              />
              <Input
                label={t('onboarding.regNumberLabel')}
                placeholder={t('onboarding.regNumberPlaceholder')}
                {...register('registrationNumber', { required: t('onboarding.regNumberReq') })}
                error={errors.registrationNumber?.message}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label={t('onboarding.contactPersonLabel')}
                placeholder={t('onboarding.contactPersonPlaceholder')}
                {...register('contactPerson', { required: t('onboarding.contactPersonReq') })}
                error={errors.contactPerson?.message}
              />
              <Input
                label={t('onboarding.emailLabel')}
                type="email"
                placeholder={t('onboarding.emailPlaceholder')}
                {...register('email', { required: t('onboarding.emailReq') })}
                error={errors.email?.message}
              />
              <Input
                label={t('onboarding.phoneLabel')}
                placeholder={t('onboarding.phonePlaceholder')}
                {...register('phone', { required: t('onboarding.phoneReq') })}
                error={errors.phone?.message}
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-[13px] font-medium text-[#171717]">
                  {t('onboarding.aboutLabel')}
                </label>
                <span className="text-xs text-text-muted custody-stamp">{t('onboarding.aboutCount', { count: descriptionValue.length })}</span>
              </div>
              <textarea
                rows={3}
                maxLength={500}
                {...register('description')}
                placeholder={t('onboarding.aboutPlaceholder')}
                className="w-full px-3 py-2 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] placeholder:text-text-muted focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-2">
                {t('onboarding.servicesLabel')}
              </label>
              <div className="flex flex-wrap gap-2">
                {SERVICE_IDS.map((srvId) => {
                  const selected = selectedServices.includes(srvId);
                  return (
                    <button
                      key={srvId}
                      type="button"
                      onClick={() => toggleService(srvId)}
                      className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
                        selected
                          ? 'bg-[#0F766E] text-white'
                          : 'bg-[#F4F4F5] text-[#525252] hover:text-[#171717]'
                      }`}
                    >
                      {t(`onboarding.services.${srvId}`)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={t('onboarding.beneficiariesLabel')}
                type="number"
                placeholder={t('onboarding.beneficiariesPlaceholder')}
                {...register('beneficiariesPerMonth')}
              />
              <Input
                label={t('onboarding.websiteLabel')}
                placeholder={t('onboarding.websitePlaceholder')}
                {...register('website')}
              />
            </div>

            <div className="flex justify-end pt-4">
              <Button variant="primary" onClick={handleNextStep}>
                {t('onboarding.nextLocationBtn')}
                <ArrowRight size={16} className="ml-1.5" />
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* STEP 2: LOCATION & GOOGLE MAPS PICKER */}
      {step === 2 && (
        <Card className="p-6 sm:p-8 space-y-6">
          <div>
            <h3 className="text-lg font-semibold text-text-heading">{t('onboarding.step2Heading')}</h3>
            <p className="text-xs text-text-muted mt-0.5">
              {t('onboarding.step2Subheading')}
            </p>
          </div>

          <LocationPickerSwitch
            value={pinConfirmed ? coords : null}
            onChange={handleLocationChange}
            onAddressResolved={handleAddressResolved}
            height="h-72 sm:h-80"
          />

          <p className="text-xs text-text-muted flex items-center gap-1.5">
            <MapPin size={13} className="text-primary-700" />
            <span>{t('onboarding.mapDragHint')}</span>
          </p>

          {hasPinAddressMismatch(watchedAddressFields, lastResolvedAddress) && lastResolvedAddress && (
            <div
              role="status"
              data-testid="ngo-pin-address-mismatch-chip"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-950"
            >
              <span className="inline-flex items-center gap-1.5 font-medium">
                <AlertTriangle size={14} className="text-amber-600 shrink-0" aria-hidden="true" />
                <span>{t('onboarding.mismatchChip')}</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  applyResolvedAddress(lastResolvedAddress);
                  setManualAddressDirty(false);
                  setManualFields({
                    address: false,
                    area: false,
                    city: false,
                    district: false,
                    state: false,
                    pincode: false,
                  });
                }}
                className="bg-white border-amber-300 text-amber-900 hover:bg-amber-100/60"
              >
                {t('onboarding.updateFromPinBtn')}
              </Button>
            </div>
          )}

          {lastResolvedAddress && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-teal-50/70 border border-teal-900/10 px-3.5 py-2">
              <p className="text-xs text-[#171717]">
                {t('onboarding.refreshHint')}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  applyResolvedAddress(lastResolvedAddress);
                  setManualAddressDirty(false);
                  setManualFields({
                    address: false,
                    area: false,
                    city: false,
                    district: false,
                    state: false,
                    pincode: false,
                  });
                }}
              >
                {t('onboarding.updateFromPinBtn')}
              </Button>
            </div>
          )}

          {/* Address Fields */}
          <div className="space-y-4 pt-2">
            <Input
              label={t('onboarding.addrLineLabel')}
              placeholder={t('onboarding.addrLinePlaceholder')}
              {...register('address', {
                required: t('onboarding.addrLineReq'),
                onChange: () => {
                  setManualAddressDirty(true);
                  setManualFields((prev) => ({ ...prev, address: true }));
                },
              })}
              error={errors.address?.message}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={t('onboarding.areaLabel')}
                placeholder={t('onboarding.areaPlaceholder')}
                maxLength={80}
                {...register('area', {
                  onChange: () => {
                    setManualAddressDirty(true);
                    setManualFields((prev) => ({ ...prev, area: true }));
                  },
                })}
              />

              <div>
                <Input
                  label={t('onboarding.cityLabel')}
                  placeholder={t('onboarding.cityPlaceholder')}
                  list="ngo-city-suggestions"
                  {...register('city', {
                    required: t('onboarding.cityReq'),
                    onChange: () => {
                      setManualAddressDirty(true);
                      setManualFields((prev) => ({ ...prev, city: true }));
                    },
                  })}
                  error={errors.city?.message}
                />
                <datalist id="ngo-city-suggestions">
                  {CITY_SUGGESTIONS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <Input
                label={t('onboarding.districtLabel')}
                placeholder={t('onboarding.districtPlaceholder')}
                maxLength={80}
                {...register('district', {
                  onChange: () => {
                    setManualAddressDirty(true);
                    setManualFields((prev) => ({ ...prev, district: true }));
                  },
                })}
              />

              <div>
                <label
                  htmlFor="ngo-state-select"
                  className="block text-xs font-semibold text-text-heading mb-1.5"
                >
                  {t('onboarding.stateLabel')} <span className="text-rose-500">*</span>
                </label>
                <select
                  id="ngo-state-select"
                  aria-label={t('onboarding.stateAria')}
                  {...register('state', {
                    required: t('onboarding.stateReq'),
                    onChange: () => {
                      setManualAddressDirty(true);
                      setManualFields((prev) => ({ ...prev, state: true }));
                    },
                  })}
                  className="w-full min-h-[42px] px-3 py-2 text-xs rounded-xl bg-white border border-slate-200 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                >
                  <option value="">{t('onboarding.statePlaceholder')}</option>
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                {errors.state?.message && (
                  <p className="text-xs text-[#DC2626] mt-1">{errors.state.message}</p>
                )}
              </div>

              <Input
                label={t('onboarding.pincodeLabel')}
                placeholder="425408"
                maxLength={6}
                inputMode="numeric"
                {...register('pincode', {
                  required: t('onboarding.pincodeReq'),
                  pattern: {
                    value: /^[1-9]\d{5}$/,
                    message: t('onboarding.pincodePattern'),
                  },
                  onChange: () => {
                    setManualAddressDirty(true);
                    setManualFields((prev) => ({ ...prev, pincode: true }));
                  },
                })}
                error={errors.pincode?.message}
              />
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <Button variant="ghost" onClick={() => setStep(1)}>
              <ArrowLeft size={16} className="mr-1.5" />
              {t('onboarding.backBtn')}
            </Button>
            <Button variant="primary" onClick={handleNextStep}>
              {t('onboarding.nextDocsBtn')}
              <ArrowRight size={16} className="ml-1.5" />
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 3: OFFICIAL DOCUMENTS */}
      {step === 3 && (
        <Card className="p-6 sm:p-8 space-y-6">
          <div>
            <h3 className="text-lg font-semibold text-text-heading">{t('onboarding.step3Heading')}</h3>
            <p className="text-xs text-text-muted mt-0.5">
              {t('onboarding.step3Subheading')}
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1.5">
                {t('onboarding.docTypeLabel')}
              </label>
              <select
                aria-label={t('onboarding.docTypeAria')}
                value={selectedDocType}
                onChange={(e) => setSelectedDocType(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 text-sm bg-white text-[#171717] focus:outline-none focus:border-[#0F766E]"
              >
                {DOC_TYPE_IDS.filter(
                  (dId) => dId !== 'clinic_license' || selectedType === 'charitable_clinic'
                ).map((dId) => (
                  <option key={dId} value={dId}>
                    {t(`onboarding.docTypes.${dId}`)}
                  </option>
                ))}
              </select>
            </div>

            <div
              {...getRootProps()}
              className={`p-8 rounded-xl border border-dashed text-center transition-colors cursor-pointer ${
                isDragActive
                  ? 'border-[#0F766E] bg-[#F0FDFA]'
                  : 'border-neutral-900/15 hover:border-neutral-900/30 bg-[#FAFAFA]'
              }`}
            >
              <input {...getInputProps()} />
              <UploadCloud className="w-8 h-8 text-[#0F766E] mx-auto mb-2" strokeWidth={1.5} />
              <p className="text-sm font-medium text-[#171717]">
                {isDragActive ? t('onboarding.dropActive') : t('onboarding.dropIdle')}
              </p>
              <p className="text-xs text-text-muted mt-1">{t('onboarding.dropHint')}</p>
            </div>

            {uploadingDoc && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-text-muted">
                  <span>{t('onboarding.uploadingDoc')}</span>
                  <span className="custody-stamp">{uploadProgress}%</span>
                </div>
                <div className="h-1 bg-[#F4F4F5] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F766E] transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <h4 className="text-[13px] font-medium text-[#171717]">
              {t('onboarding.uploadedDocsCount', { count: org?.documents?.length || 0 })}
            </h4>

            {(!org?.documents || org.documents.length === 0) ? (
              <p className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200">
                {t('onboarding.noDocsAlert')}
              </p>
            ) : (
              <div className="space-y-2">
                {org.documents.map((doc) => (
                  <div
                    key={doc._id}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-white shadow-soft"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
                        <FileText size={18} />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-text-heading">{doc.originalName}</p>
                        <p className="text-xs text-text-muted capitalize">
                          {t(`onboarding.docTypes.${doc.type}`, {
                            defaultValue: doc.type.replace(/_/g, ' '),
                          })}
                          {' • '}
                          {t('onboarding.fileSizeKb', {
                            size: (doc.size / 1024).toFixed(1),
                            defaultValue: `${(doc.size / 1024).toFixed(1)} KB`,
                          })}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleViewDoc(doc._id)}
                        className="text-teal-700 hover:text-teal-900"
                      >
                        <Eye size={14} className="mr-1" />
                        {t('onboarding.viewDocBtn')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteDoc(doc._id)}
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <Button variant="ghost" onClick={() => setStep(2)}>
              <ArrowLeft size={16} className="mr-1.5" />
              {t('onboarding.backBtn')}
            </Button>
            <Button variant="primary" onClick={handleNextStep}>
              {t('onboarding.nextReviewBtn')}
              <ArrowRight size={16} className="ml-1.5" />
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 4: REVIEW AND SUBMIT */}
      {step === 4 && (
        <Card className="p-6 sm:p-8 space-y-6">
          <div>
            <h3 className="text-lg font-semibold text-text-heading">{t('onboarding.step4Heading')}</h3>
            <p className="text-xs text-text-muted mt-0.5">
              {t('onboarding.step4Subheading')}
            </p>
          </div>

          {/* Review Sections */}
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[13px] font-medium text-[#171717]">
                  {t('onboarding.reviewSec1')}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs text-[#0F766E] font-medium hover:underline"
                >
                  {t('onboarding.editBtn')}
                </button>
              </div>
              <div className="text-xs text-[#525252] space-y-1">
                <p><strong className="font-medium text-[#171717]">{t('onboarding.namePrefix')}</strong> {org?.name}</p>
                <p><strong className="font-medium text-[#171717]">{t('onboarding.catPrefix')}</strong> {org?.type?.replace('_', ' ')}</p>
                <p><strong className="font-medium text-[#171717]">{t('onboarding.regPrefix')}</strong> <span className="custody-stamp">{org?.registrationNumber}</span></p>
                <p><strong className="font-medium text-[#171717]">{t('onboarding.contactPrefix')}</strong> {org?.contactPerson} ({org?.email}, {org?.phone})</p>
                <p><strong className="font-medium text-[#171717]">{t('onboarding.servicesPrefix')}</strong> {org?.servicesOffered?.join(', ')}</p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[13px] font-medium text-[#171717]">
                  {t('onboarding.reviewSec2')}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs text-[#0F766E] font-medium hover:underline"
                >
                  {t('onboarding.editBtn')}
                </button>
              </div>
              <div className="text-xs text-[#525252] space-y-3">
                <p>
                  <strong className="font-medium text-[#171717]">{t('onboarding.addressPrefix')}</strong>{' '}
                  {[
                    org?.address,
                    org?.area,
                    org?.city,
                    org?.district ? t('onboarding.districtSuffix', { district: org.district }) : '',
                    org?.state,
                  ]
                    .filter(Boolean)
                    .join(', ')}{' '}
                  {org?.pincode ? `- ${org.pincode}` : ''}
                </p>
                <PreviewSwitch
                  value={coords}
                  height="h-44"
                  title={t('onboarding.facilityPreviewTitle')}
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[13px] font-medium text-[#171717]">
                  {t('onboarding.reviewSec3', { count: org?.documents?.length || 0 })}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="text-xs text-[#0F766E] font-medium hover:underline"
                >
                  {t('onboarding.editBtn')}
                </button>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {org?.documents?.map((doc) => (
                  <Badge key={doc._id} color="success" dot className="capitalize">
                    {doc.type.replace(/_/g, ' ')}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          {/* Genuine Consent Checkbox */}
          <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 flex items-start gap-3">
            <input
              type="checkbox"
              id="consent"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 rounded text-primary-700 focus:ring-teal-500 w-4 h-4 cursor-pointer"
            />
            <label htmlFor="consent" className="text-xs text-teal-900 leading-relaxed cursor-pointer">
              {t('onboarding.consentLabel')}
            </label>
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <Button variant="ghost" onClick={() => setStep(3)}>
              <ArrowLeft size={16} className="mr-1.5" />
              {t('onboarding.backBtn')}
            </Button>
            <Button
              variant="primary"
              disabled={!consentGiven}
              onClick={() => setConfirmSubmitModal(true)}
            >
              {t('onboarding.submitAppBtn')}
            </Button>
          </div>
        </Card>
      )}

      {/* Confirmation Modal */}
      <Modal
        isOpen={confirmSubmitModal}
        onClose={() => setConfirmSubmitModal(false)}
        title={t('onboarding.confirmModalTitle')}
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-text-body leading-relaxed">
            {t('onboarding.confirmModalBody', { name: org?.name })}
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setConfirmSubmitModal(false)}>
              {t('onboarding.cancelBtn')}
            </Button>
            <Button variant="primary" loading={submitting} onClick={handleFinalSubmit}>
              {t('onboarding.confirmSubmitBtn')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

