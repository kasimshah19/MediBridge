import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDropzone } from 'react-dropzone';
import {
  Pill,
  Camera,
  ScanText,
  MapPin,
  CheckSquare,
  Plus,
  Trash2,
  Copy,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  AlertOctagon,
  XCircle,
  Clock,
  ArrowRight,
  ArrowLeft,
  UploadCloud,
  Eye,
  Info,
  ShieldCheck,
  Check,
  RotateCcw,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import Stepper from '../../components/ui/Stepper';
import Modal from '../../components/ui/Modal';
import MonthYearPicker from '../../components/ui/MonthYearPicker';
import LocationPickerSwitch from '../../components/maps/LocationPickerSwitch';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import PreviewSwitch from '../../components/maps/PreviewSwitch';
import {
  INDIAN_STATES,
  CITY_SUGGESTIONS,
  normalizeIndianStateName,
  hasPinAddressMismatch,
} from '../../components/maps/indiaGeo';
import Lightbox from '../../components/ui/Lightbox';
import { DonationSuccessArtwork } from '../../components/illustrations/DonationArtwork';
import { useAuth } from '../../context/AuthContext';
import {
  createDraftDonation,
  getDonationById,
  updateDraftDonation,
  uploadItemPhoto,
  deleteItemPhoto,
  getItemPhotoBlob,
  submitDonation,
  checkDonationDuplicates,
} from '../../api/donation.api';
import { getPublicConfig } from '../../api/public.api';
import { suggestMedicines } from '../../api/medicine.api';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import {
  suggestCategoryClient,
  THERAPEUTIC_CATEGORY_ARRAY,
} from '../../utils/categorySuggestions';
import AssistHint from '../../components/ui/AssistHint';
import DuplicateWarningNotice, {
  findLocalDraftDuplicates,
} from '../../components/donations/DuplicateWarningNotice';
import ImageQualityNotice from '../../components/donations/ImageQualityNotice';
import { analyzeImageQuality } from '../../utils/imageQuality';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { createIdempotencyKey } from '../../utils/idempotency';
import { getIntlLocale } from '../../i18n';

const OcrScanPanel = lazy(() => import('../../components/ocr/OcrScanPanel'));

const isScanSourced = (src) => src === 'scan_device';

const ScanVerifiedChip = ({ show, label }) =>
  show ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 mt-1">
      {label}
    </span>
  ) : null;

const ALLOWED_FIELD_SOURCE_KEYS = [
  'name',
  'genericName',
  'manufacturer',
  'medicineType',
  'unitsPerPack',
  'storageCondition',
  'isPrescriptionOnly',
  'expiry',
  'manufacturing',
  'batch',
];

function sanitizeFieldSourcesForApi(src = {}) {
  const out = {};
  for (const key of ALLOWED_FIELD_SOURCE_KEYS) {
    if (src[key]) out[key] = src[key];
  }
  return out;
}

const MEDICINE_TYPE_IDS = [
  'tablet',
  'capsule',
  'syrup',
  'ointment',
  'drops',
  'inhaler',
  'powder',
  'injection',
  'other',
];

const PACKAGING_CONDITION_DEFS = [
  { id: 'sealed', accepted: true },
  { id: 'opened', accepted: false },
  { id: 'damaged', accepted: false },
  { id: 'loose_tablets', accepted: false },
];

const STORAGE_CONDITION_IDS = [
  'room_temperature',
  'refrigerated',
  'unknown',
  'exposed_heat_or_moisture',
];

const MEDICINE_UNIT_IDS = ['strip', 'box', 'bottle', 'tube', 'pack', 'vial'];

const TIME_SLOT_DEFS = [
  { value: 'Morning (9 AM - 12 PM)', key: 'morning' },
  { value: 'Afternoon (12 PM - 4 PM)', key: 'afternoon' },
  { value: 'Evening (4 PM - 7 PM)', key: 'evening' },
  { value: 'Anytime (9 AM - 6 PM)', key: 'anytime' },
];

const COLD_CHAIN_KEYWORDS = [
  'insulin',
  'vaccine',
  'vaccin',
  'interferon',
  'heparin',
  'erythropoietin',
  'filgrastim',
  'botox',
];

const CONTROLLED_KEYWORDS = [
  'morphine',
  'codeine',
  'fentanyl',
  'tramadol',
  'alprazolam',
  'diazepam',
  'clonazepam',
  'zolpidem',
  'methadone',
  'buprenorphine',
  'phenobarbital',
  'lorazepam',
];

function createDefaultItem() {
  return {
    _tempId: `item_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    _id: undefined,
    name: '',
    genericName: '',
    manufacturer: '',
    batchNumber: '',
    expiryDate: '',
    manufacturingDate: '',
    quantity: 1,
    unit: 'strip',
    unitsPerPack: '',
    medicineType: 'tablet',
    category: '',
    categorySource: null,
    packagingCondition: 'sealed',
    storageCondition: 'room_temperature',
    storageHistory: '',
    isPrescriptionOnly: false,
    fieldSources: {
      name: 'manual',
      genericName: 'manual',
      manufacturer: 'manual',
      medicineType: 'manual',
      unitsPerPack: 'manual',
      storageCondition: 'manual',
      isPrescriptionOnly: 'manual',
      expiry: 'manual',
      manufacturing: 'manual',
      batch: 'manual',
    },
    _dirtyFields: {},
    _ocrFillSummary: null,
    photos: [],
  };
}

export default function DonateWizard() {
  const { id: draftIdFromUrl } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation(['donor', 'common']);
  const intlLocale = getIntlLocale(i18n.language);
  const isOnline = useOnlineStatus();

  usePageMeta({ title: t('wizard.pageTitle') });

  const [activeStep, setActiveStep] = useState(0);
  const [draftId, setDraftId] = useState(draftIdFromUrl || null);
  const [loading, setLoading] = useState(Boolean(draftIdFromUrl));
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Policy configuration from server
  const [config, setConfig] = useState({
    minShelfLifeDays: 90,
    maxItems: 10,
    maxPhotos: 4,
    ocr: {
      engines: ['device'],
      geminiAvailable: false,
    },
  });

  // Step 1: Medicines list
  const [items, setItems] = useState([createDefaultItem()]);
  const [expandedIndex, setExpandedIndex] = useState(0);

  // OCR Scanner state & queued photos to attach on draft save
  const [ocrScanner, setOcrScanner] = useState({
    open: false,
    itemIndex: 0,
    initialFile: null,
    initialFiles: null,
    allowAttach: true,
  });
  const [pendingScanFiles, setPendingScanFiles] = useState({});
  const [autocompleteState, setAutocompleteState] = useState({
    itemIndex: null,
    field: null,
    options: [],
    didYouMean: null,
    canonicalSuggestion: null,
  });
  const { enabled: nameNormEnabled } = useFeatureEnabled('nameNormalization');
  const { enabled: dupWarningEnabled } = useFeatureEnabled('dupWarning');
  const { enabled: categoriesEnabled } = useFeatureEnabled('categories');
  const [serverDupWarnings, setServerDupWarnings] = useState({});
  const [dismissedDupSigs, setDismissedDupSigs] = useState({});

  // Step 2: Photos metadata and local blob cache
  // itemPhotosMap: { [itemId]: [{ _id, originalName, size, blobUrl, uploading }] }
  const [photoBlobMap, setPhotoBlobMap] = useState({});
  const { enabled: imageQualityEnabled } = useFeatureEnabled('imageQuality');
  const [pendingQualityByItem, setPendingQualityByItem] = useState({});
  const [checkingQualityByItem, setCheckingQualityByItem] = useState({});

  // Step 3: Pickup & Contact
  const [pickupAddress, setPickupAddress] = useState({
    line1: user?.address || '',
    area: user?.area || '',
    city: user?.city || '',
    district: user?.district || '',
    state: normalizeIndianStateName(user?.state) || user?.state || '',
    pincode: user?.pincode || '',
  });
  const [location, setLocation] = useState(null);
  const [manuallyEditedAddress, setManuallyEditedAddress] = useState({
    line1: false,
    area: false,
    city: false,
    district: false,
    state: false,
    pincode: false,
  });
  const [lastPinAddress, setLastPinAddress] = useState(null);
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [preferredTimeSlot, setPreferredTimeSlot] = useState('Anytime (9 AM - 6 PM)');
  const [notes, setNotes] = useState('');

  // Step 4: Declarations & Submit
  const [declarations, setDeclarations] = useState({
    sealedAndUnused: false,
    storedProperly: false,
    notControlled: false,
    genuineInfo: false,
  });
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [submitResult, setSubmitResult] = useState(null);

  // Lightbox preview state
  const [lightboxState, setLightboxState] = useState({ isOpen: false, src: '', title: '' });

  // 1. Fetch public platform policy config
  useEffect(() => {
    getPublicConfig()
      .then((res) => {
        if (res?.data) {
          setConfig({
            minShelfLifeDays: res.data.minShelfLifeDays || 90,
            maxItems: res.data.maxItems || 10,
            maxPhotos: res.data.maxPhotos || 4,
            ocr: res.data.ocr || { engines: ['device'], geminiAvailable: false },
          });
        }
      })
      .catch(() => {});
  }, []);

  // 2. Load existing draft if resuming
  useEffect(() => {
    if (draftIdFromUrl) {
      setLoading(true);
      getDonationById(draftIdFromUrl)
        .then((res) => {
          const donation = res.data;
          if (donation) {
            setDraftId(donation._id);
            if (donation.items && donation.items.length > 0) {
              setItems(
                donation.items.map((it) => ({
                  ...it,
                  category: it.category || '',
                  categorySource: it.categorySource || null,
                }))
              );
            }
            if (donation.pickupAddress) {
              const pa = donation.pickupAddress;
              const isPlaceholder =
                !pa.line1 ||
                pa.line1 === 'Address Pending' ||
                pa.city === 'City Pending';
              setPickupAddress(
                isPlaceholder
                  ? {
                      line1: user?.address || '',
                      area: user?.area || '',
                      city: user?.city || '',
                      district: user?.district || '',
                      state: normalizeIndianStateName(user?.state) || user?.state || '',
                      pincode: user?.pincode || '',
                    }
                  : {
                      line1: pa.line1 || '',
                      area: pa.area || '',
                      city: pa.city || '',
                      district: pa.district || '',
                      state: normalizeIndianStateName(pa.state) || pa.state || '',
                      pincode: pa.pincode || '',
                    }
              );
            }
            if (donation.location?.coordinates) {
              setLocation({
                lat: donation.location.coordinates[1],
                lng: donation.location.coordinates[0],
              });
            }
            if (donation.contactPhone) setContactPhone(donation.contactPhone);
            if (donation.preferredTimeSlot) setPreferredTimeSlot(donation.preferredTimeSlot);
            if (donation.notes) setNotes(donation.notes);
            if (donation.declarations) setDeclarations(donation.declarations);

            // Fetch blobs for existing photos
            donation.items?.forEach((item) => {
              item.photos?.forEach((p) => {
                getItemPhotoBlob(donation._id, item._id, p._id)
                  .then((blobUrl) => {
                    setPhotoBlobMap((prev) => ({ ...prev, [p._id]: blobUrl }));
                  })
                  .catch(() => {});
              });
            });
          }
        })
        .catch((err) => {
          toast.error(getApiErrorMessage(err, t('wizard.toasts.loadDraftError')));
          navigate('/donor/donations');
        })
        .finally(() => setLoading(false));
    }
  }, [draftIdFromUrl, navigate, t]);

  // Client-side rule warnings helper
  const getClientSideWarnings = (item) => {
    const warnings = [];

    // Expiry check
    if (item.expiryDate) {
      let expiryTime;
      if (/^\d{4}-\d{2}/.test(item.expiryDate)) {
        const [y, m] = item.expiryDate.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        expiryTime = new Date(y, m - 1, lastDay, 23, 59, 59).getTime();
      } else {
        expiryTime = new Date(item.expiryDate).getTime();
      }

      const now = Date.now();
      const remainingDays = Math.ceil((expiryTime - now) / (1000 * 60 * 60 * 24));

      if (remainingDays <= 0) {
        warnings.push({
          type: 'danger',
          code: 'EXPIRED',
          text: t('wizard.warnings.expired'),
        });
      } else if (remainingDays < config.minShelfLifeDays) {
        warnings.push({
          type: 'danger',
          code: 'SHELF_LIFE_TOO_SHORT',
          text: t('wizard.warnings.shelfLifeShort', {
            days: remainingDays,
            minDays: config.minShelfLifeDays,
          }),
        });
      }
    }

    // Packaging check
    if (item.packagingCondition === 'loose_tablets') {
      warnings.push({
        type: 'danger',
        code: 'LOOSE_TABLETS',
        text: t('wizard.warnings.looseTablets'),
      });
    } else if (item.packagingCondition === 'opened' || item.packagingCondition === 'damaged') {
      warnings.push({
        type: 'danger',
        code: 'PACKAGING_NOT_SEALED',
        text: t('wizard.warnings.packagingNotSealed'),
      });
    }

    // Injection check
    if (item.medicineType === 'injection' || item.unit === 'vial') {
      warnings.push({
        type: 'danger',
        code: 'INJECTION_NOT_ACCEPTED',
        text: t('wizard.warnings.injectionNotAccepted'),
      });
    }

    // Cold chain check
    const nameStr = `${item.name || ''} ${item.genericName || ''}`.toLowerCase();
    const isColdKeyword = COLD_CHAIN_KEYWORDS.find((k) => nameStr.includes(k));
    if (item.storageCondition === 'refrigerated' || isColdKeyword) {
      warnings.push({
        type: 'danger',
        code: 'COLD_CHAIN_NOT_ACCEPTED',
        text: t('wizard.warnings.coldChainNotAccepted', {
          keyword: isColdKeyword || t('wizard.warnings.coldChainDefault'),
        }),
      });
    }

    // Controlled substance check
    const isControlled = CONTROLLED_KEYWORDS.find((k) => nameStr.includes(k));
    if (isControlled) {
      warnings.push({
        type: 'danger',
        code: 'CONTROLLED_SUBSTANCE',
        text: t('wizard.warnings.controlledSubstance', { keyword: isControlled }),
      });
    }

    // Storage condition
    if (item.storageCondition === 'exposed_heat_or_moisture') {
      warnings.push({
        type: 'danger',
        code: 'BAD_STORAGE',
        text: t('wizard.warnings.badStorage'),
      });
    }

    return warnings;
  };

  // Remaining days label helper
  const getShelfLifeChip = (expiryDate) => {
    if (!expiryDate) return null;
    let expiryTime;
    if (/^\d{4}-\d{2}/.test(expiryDate)) {
      const [y, m] = expiryDate.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      expiryTime = new Date(y, m - 1, lastDay, 23, 59, 59).getTime();
    } else {
      expiryTime = new Date(expiryDate).getTime();
    }

    const remainingDays = Math.ceil((expiryTime - Date.now()) / (1000 * 60 * 60 * 24));

    if (remainingDays <= 0) {
      return <Badge color="danger">{t('wizard.shelfChip.expired')}</Badge>;
    }
    if (remainingDays < config.minShelfLifeDays) {
      return <Badge color="danger">{t('wizard.shelfChip.tooShort', { days: remainingDays })}</Badge>;
    }
    if (remainingDays <= 180) {
      return <Badge color="warning">{t('wizard.shelfChip.remaining', { days: remainingDays })}</Badge>;
    }
    return <Badge color="success">{t('wizard.shelfChip.shelfLife', { days: remainingDays })}</Badge>;
  };

  // Item management in Step 1
  const handleAddItem = () => {
    if (items.length >= config.maxItems) {
      toast.error(t('wizard.toasts.maxItemsError', { max: config.maxItems }));
      return;
    }
    const newItem = createDefaultItem();
    setItems((prev) => [...prev, newItem]);
    setExpandedIndex(items.length);
  };

  const handleDuplicateItem = (index) => {
    if (items.length >= config.maxItems) {
      toast.error(t('wizard.toasts.maxItemsError', { max: config.maxItems }));
      return;
    }
    const target = items[index];
    const duplicated = {
      ...target,
      _id: undefined,
      _tempId: `item_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      batchNumber: '',
      photos: [],
    };
    setItems((prev) => [...prev, duplicated]);
    setExpandedIndex(items.length);
    toast.success(t('wizard.toasts.duplicatedToast'));
  };

  const handleRemoveItem = (index) => {
    if (items.length <= 1) {
      toast.error(t('wizard.toasts.minOneItemError'));
      return;
    }
    setItems((prev) => prev.filter((_, i) => i !== index));
    if (expandedIndex >= index) {
      setExpandedIndex(Math.max(0, expandedIndex - 1));
    }
  };

  const handleItemFieldChange = (index, field, value) => {
    const fieldToSourceKey = {
      name: 'name',
      genericName: 'genericName',
      manufacturer: 'manufacturer',
      medicineType: 'medicineType',
      unitsPerPack: 'unitsPerPack',
      storageCondition: 'storageCondition',
      isPrescriptionOnly: 'isPrescriptionOnly',
      expiryDate: 'expiry',
      manufacturingDate: 'manufacturing',
      batchNumber: 'batch',
    };
    const sourceKey = fieldToSourceKey[field];

    setItems((prev) => {
      const copy = [...prev];
      const current = copy[index];
      if (!current) return prev;
      const nextSources = { ...(current.fieldSources || {}) };
      if (sourceKey && isScanSourced(nextSources[sourceKey])) {
        nextSources[sourceKey] = 'scan_edited';
      }
      const nextDirty = {
        ...(current._dirtyFields || {}),
        [field]: true,
      };
      copy[index] = {
        ...current,
        [field]: value,
        _dirtyFields: nextDirty,
        ...(sourceKey ? { fieldSources: nextSources } : {}),
      };
      return copy;
    });

    // Debounced autocomplete fetch for name / manufacturer (never auto-applies)
    if (field === 'name' || field === 'manufacturer') {
      const q = String(value || '').trim();
      if (q.length < 2) {
        setAutocompleteState({ itemIndex: null, field: null, options: [] });
      }
    }
  };

  // Debounced autocomplete query against GET /api/medicines/suggest?q=
  const activeAutoItem = items[expandedIndex];
  const autoQuery =
    autocompleteState.itemIndex === expandedIndex && autocompleteState.field
      ? String(activeAutoItem?.[autocompleteState.field] || '').trim()
      : '';

  useEffect(() => {
    if (!autocompleteState.field || autoQuery.length < 2) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      suggestMedicines(autoQuery)
        .then((res) => {
          if (!active) return;
          const payload = res?.data || {};
          const list =
            autocompleteState.field === 'name'
              ? payload.names || []
              : payload.manufacturers || [];
          setAutocompleteState((prev) =>
            prev.field === autocompleteState.field
              ? {
                  ...prev,
                  options: list.slice(0, 8),
                  didYouMean: autocompleteState.field === 'name' ? payload.didYouMean || null : null,
                  canonicalSuggestion:
                    autocompleteState.field === 'name' ? payload.canonicalSuggestion || null : null,
                  suggestedCategory:
                    autocompleteState.field === 'name' ? payload.suggestedCategory || null : null,
                }
              : prev
          );
        })
        .catch(() => {
          if (active) {
            setAutocompleteState((prev) => ({
              ...prev,
              options: [],
              didYouMean: null,
              canonicalSuggestion: null,
            }));
          }
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [autoQuery, autocompleteState.field]);

  // Debounced server duplicate check on Step 1 when name + batchNumber + expiryDate are filled (and after scan apply)
  const dupSignature = items
    .map((it) => `${String(it.name || '').trim()}|${String(it.batchNumber || '').trim()}|${String(it.expiryDate || '').trim()}`)
    .join(';;');

  useEffect(() => {
    if (!dupWarningEnabled || activeStep !== 0) {
      setServerDupWarnings({});
      return undefined;
    }

    const readyPayload = [];
    const indexMap = [];
    items.forEach((it, idx) => {
      const n = String(it.name || '').trim();
      const b = String(it.batchNumber || '').trim();
      const e = String(it.expiryDate || '').trim();
      if (n.length >= 2 && b.length >= 1 && e.length >= 4) {
        readyPayload.push({ name: n, batchNumber: b, expiry: e });
        indexMap.push(idx);
      }
    });

    if (readyPayload.length === 0) {
      setServerDupWarnings({});
      return undefined;
    }

    let active = true;
    const timer = setTimeout(() => {
      try {
        Promise.resolve(
          checkDonationDuplicates({
            excludeDonationId: draftId || undefined,
            items: readyPayload,
          })
        )
          .then((res) => {
            if (!active) return;
            const nextWarnings = {};
            const matches = res?.data?.matches || [];
            matches.forEach((m, payloadIdx) => {
              const origIdx = indexMap[payloadIdx];
              if (origIdx !== undefined && m?.level) {
                nextWarnings[origIdx] = m;
              }
            });
            setServerDupWarnings(nextWarnings);
          })
          .catch(() => {
            if (active) setServerDupWarnings({});
          });
      } catch (_mockMissingErr) {
        if (active) setServerDupWarnings({});
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [dupSignature, dupWarningEnabled, activeStep, draftId]);

  const localDraftWarnings = dupWarningEnabled ? findLocalDraftDuplicates(items) : {};

  const handleOpenOcrForItem = (
    itemIndex,
    initialFile = null,
    allowAttach = true,
    initialFiles = null
  ) => {
    setOcrScanner({
      open: true,
      itemIndex,
      initialFile,
      initialFiles,
      allowAttach,
    });
  };

  const handleReadUploadedPhoto = async (itemIdx, photo, blobUrl) => {
    if (!blobUrl) return;
    try {
      const response = await fetch(blobUrl);
      const blob = await response.blob();
      const file = new File([blob], photo.originalName || 'medicine-photo.jpg', {
        type: photo.mimeType || blob.type || 'image/jpeg',
      });
      handleOpenOcrForItem(itemIdx, file, false, null);
    } catch {
      toast.error(t('wizard.step2.noPhotoReaderError'));
    }
  };

  const handleScanAllItemPhotos = async (itemIdx) => {
    const item = items[itemIdx];
    const photos = (item?.photos || []).slice(0, 3);
    if (photos.length === 0) return;
    try {
      const entries = [];
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        const blobUrl = photoBlobMap[p._id];
        if (!blobUrl) continue;
        const response = await fetch(blobUrl);
        const blob = await response.blob();
        const file = new File([blob], p.originalName || `side-${i + 1}.jpg`, {
          type: p.mimeType || blob.type || 'image/jpeg',
        });
        entries.push({ file, label: t('ocr.scanPanel.photoLabel', { num: i + 1 }) });
      }
      if (entries.length === 0) {
        toast.error(t('wizard.step2.photosStillLoadingError'));
        return;
      }
      handleOpenOcrForItem(itemIdx, null, false, entries);
    } catch {
      toast.error(t('wizard.step2.noPhotoReaderError'));
    }
  };

  const handleOcrApply = async ({
    name,
    genericName,
    manufacturer,
    medicineType,
    unitsPerPack,
    unit,
    storageCondition,
    isPrescriptionOnly,
    expiryDate,
    manufacturingDate,
    batchNumber,
    category,
    categorySource,
    attachFile,
    attachFiles,
  }) => {
    const idx = ocrScanner.itemIndex;
    const scanSource = 'scan_device';
    const currentSnapshot = items[idx] || createDefaultItem();
    const targetKey = currentSnapshot._id || currentSnapshot._tempId;
    const filesToQueue =
      Array.isArray(attachFiles) && attachFiles.length > 0
        ? attachFiles.filter(Boolean).slice(0, config.maxPhotos)
        : attachFile
          ? [attachFile]
          : [];

    let nextFillSummary = null;

    setItems((prev) => {
      const copy = [...prev];
      const current = copy[idx];
      if (!current) return prev;
      const nextSources = { ...(current.fieldSources || {}) };
      const dirty = current._dirtyFields || {};
      const updates = {};
      let filledCount = 0;

      if (name) {
        updates.name = name;
        nextSources.name = scanSource;
        filledCount += 1;
      }
      if (genericName) {
        updates.genericName = genericName;
        nextSources.genericName = scanSource;
        filledCount += 1;
      }
      if (manufacturer) {
        updates.manufacturer = manufacturer;
        nextSources.manufacturer = scanSource;
        filledCount += 1;
      }
      if (medicineType) {
        updates.medicineType = medicineType;
        nextSources.medicineType = scanSource;
        filledCount += 1;
      }
      if (unitsPerPack !== undefined && unitsPerPack !== null && unitsPerPack !== '') {
        updates.unitsPerPack = Number(unitsPerPack);
        nextSources.unitsPerPack = scanSource;
        filledCount += 1;
      }
      if (unit) {
        updates.unit = unit;
        filledCount += 1;
      }
      if (storageCondition) {
        updates.storageCondition = storageCondition;
        nextSources.storageCondition = scanSource;
        filledCount += 1;
      }
      if (typeof isPrescriptionOnly === 'boolean') {
        updates.isPrescriptionOnly = isPrescriptionOnly;
        nextSources.isPrescriptionOnly = scanSource;
        filledCount += 1;
      }
      if (batchNumber) {
        updates.batchNumber = String(batchNumber).trim().toUpperCase();
        nextSources.batch = scanSource;
        filledCount += 1;
      }
      if (expiryDate) {
        updates.expiryDate = expiryDate;
        nextSources.expiry = scanSource;
        filledCount += 1;
      }
      if (manufacturingDate) {
        updates.manufacturingDate = manufacturingDate;
        nextSources.manufacturing = scanSource;
        filledCount += 1;
      }
      if (categoriesEnabled && category) {
        updates.category = category;
        updates.categorySource = categorySource === 'manual' ? 'manual' : 'suggested';
      }

      // Never auto-fill quantity or packaging condition; clear untouched defaults after scan so donor confirms them
      if (!dirty.quantity) {
        updates.quantity = '';
      }
      if (!dirty.packagingCondition) {
        updates.packagingCondition = '';
      }

      const mergedItem = {
        ...current,
        ...updates,
        fieldSources: nextSources,
      };

      const missingKeys = [];
      const missingLabels = [];
      if (!mergedItem.name?.trim()) {
        missingKeys.push('name');
        missingLabels.push(t('wizard.missingFieldLabels.name'));
      }
      if (!mergedItem.batchNumber?.trim()) {
        missingKeys.push('batchNumber');
        missingLabels.push(t('wizard.missingFieldLabels.batchNumber'));
      }
      if (!mergedItem.expiryDate) {
        missingKeys.push('expiryDate');
        missingLabels.push(t('wizard.missingFieldLabels.expiryDate'));
      }
      if (!mergedItem.quantity || Number(mergedItem.quantity) < 1) {
        missingKeys.push('quantity');
        missingLabels.push(t('wizard.missingFieldLabels.quantity'));
      }
      if (!mergedItem.packagingCondition) {
        missingKeys.push('packagingCondition');
        missingLabels.push(t('wizard.missingFieldLabels.packagingCondition'));
      }

      nextFillSummary = {
        filledCount,
        totalFields: 11,
        missingKeys,
        missingLabels,
      };

      copy[idx] = {
        ...mergedItem,
        _ocrFillSummary: nextFillSummary,
      };
      return copy;
    });

    // Move keyboard focus directly to the first missing required field
    setTimeout(() => {
      const firstKey = nextFillSummary?.missingKeys?.[0];
      if (!firstKey || typeof document === 'undefined') return;
      const targetEl = document.getElementById(`item-${idx}-${firstKey}`);
      targetEl?.focus?.();
    }, 50);

    if (filesToQueue.length > 0 && targetKey) {
      const targetItem = items[idx];
      const existingCount = (targetItem?.photos || []).length;
      const availableSlots = Math.max(0, config.maxPhotos - existingCount);
      const boundedFiles = filesToQueue.slice(0, availableSlots);

      if (draftId && targetItem?._id && boundedFiles.length > 0) {
        const failedToQueue = [];
        for (const f of boundedFiles) {
          try {
            const uploadRes = await uploadItemPhoto(draftId, targetItem._id, f);
            const newPhoto = uploadRes.data;
            setItems((prev) => {
              const copy = [...prev];
              if (copy[idx]) {
                copy[idx] = {
                  ...copy[idx],
                  photos: [...(copy[idx].photos || []), newPhoto],
                };
              }
              return copy;
            });
            const blobUrl = await getItemPhotoBlob(draftId, targetItem._id, newPhoto._id);
            setPhotoBlobMap((prev) => ({ ...prev, [newPhoto._id]: blobUrl }));
          } catch {
            failedToQueue.push(f);
          }
        }
        if (failedToQueue.length > 0) {
          setPendingScanFiles((prev) => ({ ...prev, [targetKey]: failedToQueue }));
        }
      } else if (boundedFiles.length > 0) {
        setPendingScanFiles((prev) => {
          const prevArr = Array.isArray(prev[targetKey])
            ? prev[targetKey]
            : prev[targetKey]
              ? [prev[targetKey]]
              : [];
          return {
            ...prev,
            [targetKey]: [...prevArr, ...boundedFiles].slice(0, config.maxPhotos),
          };
        });
      }
    }

    toast.success(t('wizard.toasts.appliedToast'));
  };

  // Autosave Draft
  const saveCurrentDraft = async () => {
    // Basic validation of Step 1
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item.name?.trim()) {
        toast.error(t('wizard.toasts.nameRequired', { num: i + 1 }));
        setExpandedIndex(i);
        return false;
      }
      if (!item.batchNumber?.trim()) {
        toast.error(t('wizard.toasts.batchRequired', { name: item.name }));
        setExpandedIndex(i);
        return false;
      }
      if (!item.expiryDate) {
        toast.error(t('wizard.toasts.expiryRequired', { name: item.name }));
        setExpandedIndex(i);
        return false;
      }
      if (!item.quantity || Number(item.quantity) < 1) {
        toast.error(t('wizard.toasts.quantityRequired', { name: item.name }));
        setExpandedIndex(i);
        return false;
      }
      if (!item.packagingCondition) {
        toast.error(t('wizard.toasts.packagingRequired', { name: item.name }));
        setExpandedIndex(i);
        return false;
      }
    }

    try {
      setSaving(true);
      const payload = {
        items: items.map((i) => ({
          _id: i._id,
          name: i.name.trim(),
          genericName: i.genericName?.trim() || '',
          manufacturer: i.manufacturer?.trim() || '',
          batchNumber: i.batchNumber.trim().toUpperCase(),
          manufacturingDate: i.manufacturingDate || null,
          expiryDate: i.expiryDate,
          quantity: Number(i.quantity) || 1,
          unit: i.unit,
          unitsPerPack: i.unitsPerPack ? Number(i.unitsPerPack) : null,
          medicineType: i.medicineType,
          ...(categoriesEnabled
            ? {
                category: i.category || null,
                categorySource: i.category ? i.categorySource || 'manual' : null,
              }
            : {}),
          packagingCondition: i.packagingCondition,
          storageCondition: i.storageCondition,
          storageHistory: i.storageHistory?.trim() || '',
          isPrescriptionOnly: Boolean(i.isPrescriptionOnly),
          ...(i.fieldSources ? { fieldSources: sanitizeFieldSourcesForApi(i.fieldSources) } : {}),
        })),
        pickupAddress: {
          line1: pickupAddress.line1?.trim() || 'Address Pending',
          area: pickupAddress.area?.trim() || '',
          city: pickupAddress.city?.trim() || user?.city || 'City Pending',
          district: pickupAddress.district?.trim() || '',
          state:
            normalizeIndianStateName(pickupAddress.state) ||
            pickupAddress.state?.trim() ||
            user?.state ||
            'State Pending',
          pincode: /^[1-9]\d{5}$/.test((pickupAddress.pincode || '').trim())
            ? pickupAddress.pincode.trim()
            : '400001',
        },
        location: location || { lat: 19.076, lng: 72.8777 },
        contactPhone: contactPhone?.trim() || user?.phone || '9876543210',
        preferredTimeSlot,
        notes,
      };

      const prevKeys = items.map((i) => i._id || i._tempId);
      let savedDonationId = draftId;
      let savedItems = items;

      if (!draftId) {
        const res = await createDraftDonation(payload);
        const created = res.data;
        savedDonationId = created._id;
        setDraftId(created._id);
        if (created.items) {
          savedItems = created.items;
          setItems(created.items);
        }
        toast.success(t('wizard.toasts.draftAutosaved'));
      } else {
        const res = await updateDraftDonation(draftId, payload);
        const updated = res.data;
        if (updated.items) {
          savedItems = updated.items;
          setItems(updated.items);
        }
      }

      // Upload any pending scan photos captured in Step 1 now that donation + item IDs exist
      const keysToClear = [];
      for (let idx = 0; idx < savedItems.length; idx++) {
        const savedItem = savedItems[idx];
        const prevKey = prevKeys[idx];
        const rawQueued = pendingScanFiles[prevKey] || pendingScanFiles[savedItem?._id];
        const queuedList = Array.isArray(rawQueued)
          ? rawQueued
          : rawQueued
            ? [rawQueued]
            : [];
        let uploadedCount = (savedItem?.photos || []).length;

        for (const queuedFile of queuedList) {
          if (
            queuedFile &&
            savedDonationId &&
            savedItem?._id &&
            uploadedCount < config.maxPhotos
          ) {
            try {
              const upRes = await uploadItemPhoto(savedDonationId, savedItem._id, queuedFile);
              const uploadedPhoto = upRes.data;
              uploadedCount += 1;
              const blobUrl = await getItemPhotoBlob(
                savedDonationId,
                savedItem._id,
                uploadedPhoto._id
              );
              setPhotoBlobMap((prev) => ({ ...prev, [uploadedPhoto._id]: blobUrl }));
              setItems((prev) => {
                const copy = [...prev];
                if (copy[idx]) {
                  copy[idx] = {
                    ...copy[idx],
                    photos: [...(copy[idx].photos || []), uploadedPhoto],
                  };
                }
                return copy;
              });
            } catch {
              // Keep failed file or let user upload in Step 2
            }
          }
        }
        if (queuedList.length > 0) {
          if (prevKey) keysToClear.push(prevKey);
          if (savedItem?._id) keysToClear.push(savedItem._id);
        }
      }
      if (keysToClear.length > 0) {
        setPendingScanFiles((prev) => {
          const next = { ...prev };
          for (const k of keysToClear) delete next[k];
          return next;
        });
      }
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('wizard.toasts.autosaveError')));
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Step 2: Photo Dropzone Item Uploader
  const performPhotoUpload = async (itemIndex, file) => {
    const item = items[itemIndex];
    if (!item._id && !draftId) {
      // Must save draft first to obtain IDs
      const saved = await saveCurrentDraft();
      if (!saved) return;
    }

    const currentItemId = items[itemIndex]._id;
    if (!currentItemId || !draftId) {
      toast.error(t('wizard.step2.saveBeforePhotosError'));
      return;
    }

    if ((item.photos || []).length >= config.maxPhotos) {
      toast.error(t('wizard.step2.maxPhotosError', { max: config.maxPhotos }));
      return;
    }

    try {
      const res = await uploadItemPhoto(draftId, currentItemId, file);
      const newPhoto = res.data;

      // Update state
      setItems((prev) => {
        const copy = [...prev];
        const targetItem = { ...copy[itemIndex] };
        targetItem.photos = [...(targetItem.photos || []), newPhoto];
        copy[itemIndex] = targetItem;
        return copy;
      });

      // Fetch blob URL for preview
      const blobUrl = await getItemPhotoBlob(draftId, currentItemId, newPhoto._id);
      setPhotoBlobMap((prev) => ({ ...prev, [newPhoto._id]: blobUrl }));
      toast.success(t('wizard.step2.photoUploadedToast'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('wizard.step2.photoUploadError')));
    }
  };

  const handlePhotoUpload = async (itemIndex, file) => {
    const item = items[itemIndex];
    if ((item?.photos || []).length >= config.maxPhotos) {
      toast.error(t('wizard.step2.maxPhotosError', { max: config.maxPhotos }));
      return;
    }

    if (imageQualityEnabled && file) {
      setCheckingQualityByItem((prev) => ({ ...prev, [itemIndex]: true }));
      try {
        const quality = await analyzeImageQuality(file);
        if (
          quality &&
          quality.ok === false &&
          Array.isArray(quality.issues) &&
          quality.issues.length > 0
        ) {
          setPendingQualityByItem((prev) => ({
            ...prev,
            [itemIndex]: { file, issues: quality.issues },
          }));
          return;
        }
      } finally {
        setCheckingQualityByItem((prev) => {
          const next = { ...prev };
          delete next[itemIndex];
          return next;
        });
      }
    }

    await performPhotoUpload(itemIndex, file);
  };

  const handlePhotoDelete = async (itemIndex, photoId) => {
    const item = items[itemIndex];
    if (!draftId || !item._id) return;

    try {
      await deleteItemPhoto(draftId, item._id, photoId);
      setItems((prev) => {
        const copy = [...prev];
        const targetItem = { ...copy[itemIndex] };
        targetItem.photos = (targetItem.photos || []).filter((p) => p._id !== photoId);
        copy[itemIndex] = targetItem;
        return copy;
      });
      toast.success(t('wizard.step2.photoDeletedToast'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('wizard.step2.photoDeleteError')));
    }
  };

  // Step navigation
  const handleNext = async () => {
    if (activeStep === 0) {
      const ok = await saveCurrentDraft();
      if (!ok) return;
      setActiveStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (activeStep === 1) {
      // Validate photos step: require at least 1 photo per item
      const missingPhotos = items.some((i) => !i.photos || i.photos.length === 0);
      if (missingPhotos) {
        toast.error(t('wizard.step2.requireOnePhotoError'));
        return;
      }
      setActiveStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (activeStep === 2) {
      // Validate pickup address and location
      if (!pickupAddress.line1?.trim()) {
        toast.error(t('wizard.step3.enterLine1'));
        return;
      }
      if (!pickupAddress.city?.trim() || !pickupAddress.state?.trim()) {
        toast.error(t('wizard.step3.enterCityState'));
        return;
      }
      if (!/^[1-9]\d{5}$/.test(pickupAddress.pincode?.trim())) {
        toast.error(t('wizard.step3.enterValidPin'));
        return;
      }
      if (!location?.lat || !location?.lng) {
        toast.error(t('wizard.step3.setMapPin'));
        return;
      }
      if (!/^[6-9]\d{9}$/.test(contactPhone?.trim())) {
        toast.error(t('wizard.step3.enterValidPhone'));
        return;
      }

      await saveCurrentDraft();
      setActiveStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePrev = () => {
    setActiveStep((prev) => Math.max(0, prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Final Submit (reuses same action Idempotency-Key across retries; guards rapid clicks synchronously)
  const submitLockRef = useRef(false);
  const submitIdempKeyRef = useRef(null);
  const handleFinalSubmit = async () => {
    if (submitLockRef.current || submitting) return;
    if (!isOnline) {
      toast.error(t('common:pwa.offlineActionDisabled'));
      return;
    }
    if (
      !declarations.sealedAndUnused ||
      !declarations.storedProperly ||
      !declarations.notControlled ||
      !declarations.genuineInfo
    ) {
      toast.error(t('wizard.result.mustAgreeDeclarations'));
      return;
    }

    if (!submitIdempKeyRef.current) {
      submitIdempKeyRef.current = createIdempotencyKey();
    }

    submitLockRef.current = true;
    try {
      setSubmitting(true);
      const res = await submitDonation(draftId, declarations, submitIdempKeyRef.current);
      submitIdempKeyRef.current = null;
      setSubmitResult(res.data);
      setSubmitConfirmOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('wizard.result.submitError')));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8">
        <Spinner size="lg" />
        <p className="text-xs text-text-muted mt-3 font-semibold">{t('detail.loading')}</p>
      </div>
    );
  }

  // SUBMIT RESULT SCREEN
  if (submitResult) {
    const isScreeningRejected = submitResult.status === 'screening_rejected';

    return (
      <div className="max-w-3xl mx-auto space-y-6 py-6">
        <Card className="p-8 text-center bg-white shadow-hover border border-teal-900/10">
          <div className="mb-4 flex justify-center">
            {isScreeningRejected ? (
              <div className="w-20 h-20 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shadow-soft">
                <AlertOctagon size={42} />
              </div>
            ) : (
              <DonationSuccessArtwork />
            )}
          </div>

          <h2 className="text-2xl font-medium text-[#171717]">
            {isScreeningRejected ? t('wizard.result.safetyNoticeTitle') : t('wizard.result.submittedTitle')}
          </h2>

          <p className="text-sm text-[#525252] max-w-lg mx-auto mt-2 leading-relaxed">
            {isScreeningRejected ? (
              <>
                {t('wizard.result.rejectedDescBefore')}
                <strong className="custody-stamp font-medium text-[#991B1B]">{submitResult.donationCode}</strong>
                {t('wizard.result.rejectedDescAfter')}
              </>
            ) : (
              <>
                {t('wizard.result.submittedDescBefore')}
                <strong className="custody-stamp font-medium text-[#0F766E]">{submitResult.donationCode}</strong>
                {t('wizard.result.submittedDescAfter')}
              </>
            )}
          </p>

          <div className="inline-flex items-center gap-2 mt-4 px-3 py-1 rounded-md bg-[#F4F4F5] border border-neutral-900/8 text-xs custody-stamp font-medium text-[#171717]">
            <span>{t('wizard.result.reference', { code: submitResult.donationCode })}</span>
          </div>

          {!isScreeningRejected && (
            <p className="text-xs text-[#525252] max-w-lg mx-auto mt-3">
              <strong className="font-medium text-[#171717]">{t('wizard.result.whatHappensNextLabel')}</strong>{' '}
              {t('wizard.result.nextHint')}
            </p>
          )}

          {/* Breakdown of items */}
          <div className="mt-8 text-left space-y-3">
            <h4 className="text-xs font-medium text-text-muted">
              {t('wizard.result.breakdownTitle', { count: submitResult.items?.length || 0 })}
            </h4>

            <div className="space-y-3">
              {submitResult.items?.map((item, idx) => {
                const passed = item.screening?.status === 'passed';
                return (
                  <div
                    key={item._id || idx}
                    className={`p-4 rounded-2xl border transition-colors ${
                      passed
                        ? 'bg-emerald-50/50 border-emerald-200/80'
                        : 'bg-rose-50/50 border-rose-200/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-semibold text-xs text-text-heading">{item.name}</span>
                          <span className="text-xs font-mono text-slate-500">
                            ({item.medicineId || t('wizard.result.itemFallback', { num: idx + 1 })})
                          </span>
                        </div>
                        <p className="text-xs text-text-muted">
                          {t('wizard.result.metaLine', {
                            batch: item.batchNumber,
                            expiry: new Date(item.expiryDate).toLocaleDateString(intlLocale),
                            qty: item.quantity,
                            unit: item.unit,
                          })}
                        </p>
                      </div>

                      <Badge color={passed ? 'success' : 'danger'}>
                        {passed ? t('wizard.result.passedBadge') : t('wizard.result.notAcceptedBadge')}
                      </Badge>
                    </div>

                    {!passed && item.screening?.reasons && item.screening.reasons.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-rose-200/60 space-y-1">
                        <p className="text-xs font-semibold text-rose-800">{t('wizard.result.regulatoryReasons')}</p>
                        <ul className="text-xs text-rose-700 space-y-1 list-disc pl-5">
                          {item.screening.reasons.map((r, rIdx) => (
                            <li key={rIdx}>{r.message}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action buttons */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to={`/donor/donations/${submitResult._id}`}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold transition-colors shadow-xs"
            >
              <span>{t('wizard.result.viewDetails')}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Button
              variant="outline"
              size="md"
              onClick={() => {
                setSubmitResult(null);
                setDraftId(null);
                setItems([createDefaultItem()]);
                setActiveStep(0);
                navigate('/donor/donate');
              }}
              className="w-full sm:w-auto text-xs"
            >
              <RotateCcw size={14} className="mr-1.5" />
              <span>{t('wizard.result.donateMore')}</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Count items with warnings
  const itemsWithWarningsCount = items.filter(
    (item) => getClientSideWarnings(item).length > 0
  ).length;

  const handlePickupFieldChange = (field, value) => {
    setManuallyEditedAddress((prev) => ({ ...prev, [field]: true }));
    setPickupAddress((prev) => ({ ...prev, [field]: value }));
  };

  const handlePinAddressResolved = (addressParts) => {
    if (!addressParts) return;
    setLastPinAddress(addressParts);
    const normalizedPinState =
      normalizeIndianStateName(addressParts.state) || addressParts.state || '';
    setPickupAddress((prev) => ({
      ...prev,
      line1:
        !manuallyEditedAddress.line1 && addressParts.line1 ? addressParts.line1 : prev.line1,
      area: !manuallyEditedAddress.area && addressParts.area ? addressParts.area : prev.area,
      city: !manuallyEditedAddress.city && addressParts.city ? addressParts.city : prev.city,
      district:
        !manuallyEditedAddress.district && addressParts.district
          ? addressParts.district
          : prev.district,
      state:
        !manuallyEditedAddress.state && normalizedPinState ? normalizedPinState : prev.state,
      pincode:
        !manuallyEditedAddress.pincode && addressParts.pincode
          ? addressParts.pincode
          : prev.pincode,
    }));
  };

  const handleApplyPinAddress = () => {
    if (!lastPinAddress) return;
    const normalizedPinState =
      normalizeIndianStateName(lastPinAddress.state) || lastPinAddress.state || '';
    setPickupAddress((prev) => ({
      ...prev,
      line1: lastPinAddress.line1 || prev.line1,
      area: lastPinAddress.area ?? '',
      city: lastPinAddress.city || '',
      district: lastPinAddress.district ?? '',
      state: normalizedPinState || '',
      pincode: lastPinAddress.pincode || '',
    }));
    setManuallyEditedAddress({
      line1: false,
      area: false,
      city: false,
      district: false,
      state: false,
      pincode: false,
    });
    toast.success(t('wizard.step3.addressAppliedToast'));
  };

  const pinMismatch = hasPinAddressMismatch(pickupAddress, lastPinAddress);

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Link
            to="/donor/dashboard"
            className="text-xs text-text-muted hover:text-teal-700 transition-colors flex items-center gap-1"
          >
            <span>{t('wizard.breadcrumbDashboard')}</span>
            <span>/</span>
          </Link>
          <span className="text-xs font-semibold text-text-heading">{t('wizard.breadcrumbDonate')}</span>
        </div>
        <h1 className="text-2xl font-heading font-medium text-text-heading">
          {draftId ? t('wizard.titleResume') : t('wizard.titleNew')}
        </h1>
        <p className="text-xs text-text-muted mt-0.5">
          {t('wizard.subtitle')}
        </p>
      </div>

      {/* Stepper Progress */}
      <Stepper
        steps={[
          { title: t('wizard.steps.medicinesTitle'), description: t('wizard.steps.medicinesDesc') },
          { title: t('wizard.steps.photosTitle'), description: t('wizard.steps.photosDesc') },
          { title: t('wizard.steps.pickupTitle'), description: t('wizard.steps.pickupDesc') },
          { title: t('wizard.steps.reviewTitle'), description: t('wizard.steps.reviewDesc') },
        ]}
        activeStep={activeStep}
      />

      {/* STEP 1: MEDICINE DETAILS */}
      {activeStep === 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-text-heading">
              {t('wizard.step1.itemsCount', { count: items.length, max: config.maxItems })}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddItem}
              disabled={items.length >= config.maxItems}
              className="text-xs py-1 px-3"
            >
              <Plus size={13} className="mr-1" />
              <span>{t('wizard.step1.addAnother')}</span>
            </Button>
          </div>

          <div className="space-y-4">
            {items.map((item, index) => {
              const warnings = getClientSideWarnings(item);
              const isExpanded = expandedIndex === index;

              return (
                <Card
                  key={item._id || item._tempId}
                  className={`overflow-hidden transition-colors duration-200 border ${
                    warnings.length > 0 ? 'border-amber-200' : 'border-slate-200'
                  }`}
                >
                  {/* Card Accordion Header */}
                  <div
                    onClick={() => setExpandedIndex(isExpanded ? -1 : index)}
                    className="p-4 bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer flex items-center justify-between transition-colors border-b border-slate-100"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-teal-100/70 text-teal-800 text-xs font-semibold flex items-center justify-center flex-shrink-0">
                        #{index + 1}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-text-heading truncate">
                          {item.name || t('wizard.step1.untitledItem')}
                        </p>
                        <p className="text-xs text-text-muted">
                          {t('wizard.step1.batchQtySummary', {
                            batch: item.batchNumber || '—',
                            qty: item.quantity,
                            unit: item.unit,
                          })}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {getShelfLifeChip(item.expiryDate)}
                      {warnings.length > 0 && (
                        <span
                          className="p-1 rounded-full bg-amber-100 text-amber-700"
                          title={t('wizard.step1.hasWarningsTitle')}
                        >
                          <AlertTriangle size={14} />
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDuplicateItem(index);
                        }}
                        title={t('wizard.step1.duplicateTitle')}
                        className="p-1.5 text-text-muted hover:text-teal-700 rounded-lg hover:bg-slate-200/50"
                      >
                        <Copy size={14} />
                      </button>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveItem(index);
                          }}
                          title={t('wizard.step1.removeTitle')}
                          className="p-1.5 text-text-muted hover:text-rose-600 rounded-lg hover:bg-slate-200/50"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                      <div className="text-text-muted pl-1">
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </div>
                    </div>
                  </div>

                  {/* Card Form Body */}
                  {isExpanded && (
                    <div className="p-5 space-y-4 bg-white">
                      {/* Live Policy Warning Banner */}
                      {warnings.length > 0 && (
                        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs space-y-1">
                          <p className="font-semibold text-rose-800 flex items-center gap-1.5">
                            <AlertOctagon size={14} className="text-rose-600 flex-shrink-0" />
                            <span>{t('wizard.warnings.likelyRejectedHeader')}</span>
                          </p>
                          <ul className="text-rose-700 text-xs list-disc pl-5 space-y-0.5">
                            {warnings.map((w, wIdx) => (
                              <li key={wIdx}>{w.text}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Scan Fill Summary Banner */}
                      {item._ocrFillSummary && (
                        <div
                          role="status"
                          className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-950 flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            <strong>
                              {t('wizard.fillSummary', {
                                filled: item._ocrFillSummary.filledCount,
                                total: item._ocrFillSummary.totalFields,
                              })}
                            </strong>{' '}
                            {item._ocrFillSummary.missingLabels?.length > 0
                              ? t('wizard.missingList', {
                                  fields: item._ocrFillSummary.missingLabels.join(', '),
                                })
                              : t('wizard.allReadyVerify')}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setItems((prev) =>
                                prev.map((it, i) =>
                                  i === index ? { ...it, _ocrFillSummary: null } : it
                                )
                              )
                            }
                            className="text-[11px] font-medium text-teal-800 hover:underline"
                          >
                            {t('wizard.dismiss')}
                          </button>
                        </div>
                      )}

                      {/* Name & Generic Name */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="relative space-y-1">
                          <Input
                            id={`item-${index}-name`}
                            label={t('wizard.step1.brandLabel')}
                            placeholder={t('wizard.step1.brandPlaceholder')}
                            value={item.name}
                            onFocus={() =>
                              setAutocompleteState({
                                itemIndex: index,
                                field: 'name',
                                options: [],
                                didYouMean: null,
                                canonicalSuggestion: null,
                              })
                            }
                            onChange={(e) => {
                              setAutocompleteState((prev) => ({
                                ...prev,
                                itemIndex: index,
                                field: 'name',
                              }));
                              handleItemFieldChange(index, 'name', e.target.value);
                            }}
                            required
                          />
                          {autocompleteState.itemIndex === index &&
                            autocompleteState.field === 'name' &&
                            autocompleteState.options.length > 0 && (
                              <ul
                                role="listbox"
                                aria-label={t('wizard.step1.suggestedNamesAria')}
                                className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-slate-200 bg-white shadow-md max-h-44 overflow-y-auto py-1 text-xs"
                              >
                                {autocompleteState.options.map((opt) => (
                                  <li key={opt} role="option" aria-selected={item.name === opt}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleItemFieldChange(index, 'name', opt);
                                        setAutocompleteState({
                                          itemIndex: null,
                                          field: null,
                                          options: [],
                                          didYouMean: null,
                                          canonicalSuggestion: null,
                                        });
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-teal-50 text-slate-800"
                                    >
                                      {opt}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                          {nameNormEnabled &&
                            autocompleteState.itemIndex === index &&
                            autocompleteState.field === 'name' &&
                            (autocompleteState.didYouMean || autocompleteState.canonicalSuggestion) && (
                              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                                {autocompleteState.canonicalSuggestion?.genericKey && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-teal-900">
                                    <AssistHint
                                      variant="suggestion"
                                      label={t('common:assist.sameActiveIngredient', {
                                        generic: autocompleteState.canonicalSuggestion.genericKey,
                                      })}
                                    />
                                  </span>
                                )}
                                {autocompleteState.didYouMean?.displayName && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleItemFieldChange(
                                        index,
                                        'name',
                                        autocompleteState.didYouMean.displayName
                                      );
                                      setAutocompleteState({
                                        itemIndex: null,
                                        field: null,
                                        options: [],
                                        didYouMean: null,
                                        canonicalSuggestion: null,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-300 px-2 py-0.5 text-amber-900 font-medium"
                                  >
                                    <span>
                                      {t('common:assist.didYouMean', {
                                        name: autocompleteState.didYouMean.displayName,
                                      })}
                                    </span>
                                  </button>
                                )}
                              </div>
                            )}
                          <ScanVerifiedChip show={isScanSourced(item.fieldSources?.name)} label={t('wizard.scanChip')} />
                        </div>

                        <div className="space-y-1">
                          <Input
                            label={t('wizard.step1.genericLabel')}
                            placeholder={t('wizard.step1.genericPlaceholder')}
                            value={item.genericName}
                            onChange={(e) =>
                              handleItemFieldChange(index, 'genericName', e.target.value)
                            }
                          />
                          <ScanVerifiedChip show={isScanSourced(item.fieldSources?.genericName)} label={t('wizard.scanChip')} />
                        </div>
                      </div>

                      {/* Manufacturer, Batch & Expiry */}
                      <div className="p-3 rounded-xl bg-teal-50/60 border border-teal-200/80 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-teal-900">
                          <span className="font-semibold flex items-center gap-1.5">
                            <ScanText size={14} className="text-teal-700" />
                            {t('wizard.step1.ocrBannerTitle')}
                          </span>
                          <p className="text-[11px] text-teal-800 mt-0.5">
                            {t('wizard.step1.ocrBannerDesc')}
                            {pendingScanFiles[item._id || item._tempId] && t('wizard.step1.ocrQueuedNote')}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenOcrForItem(index, null, true, null)}
                          className="min-h-[44px] border-teal-600 text-teal-800 hover:bg-teal-100/70"
                        >
                          <Camera size={15} />
                          {t('wizard.step1.scanFromPhoto')}
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="relative space-y-1">
                          <Input
                            label={t('wizard.step1.manufacturerLabel')}
                            placeholder={t('wizard.step1.manufacturerPlaceholder')}
                            value={item.manufacturer}
                            onFocus={() =>
                              setAutocompleteState({
                                itemIndex: index,
                                field: 'manufacturer',
                                options: [],
                              })
                            }
                            onChange={(e) => {
                              setAutocompleteState((prev) => ({
                                ...prev,
                                itemIndex: index,
                                field: 'manufacturer',
                              }));
                              handleItemFieldChange(index, 'manufacturer', e.target.value);
                            }}
                          />
                          {autocompleteState.itemIndex === index &&
                            autocompleteState.field === 'manufacturer' &&
                            autocompleteState.options.length > 0 && (
                              <ul
                                role="listbox"
                                aria-label={t('wizard.step1.suggestedMfgAria')}
                                className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-slate-200 bg-white shadow-md max-h-44 overflow-y-auto py-1 text-xs"
                              >
                                {autocompleteState.options.map((opt) => (
                                  <li key={opt} role="option" aria-selected={item.manufacturer === opt}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleItemFieldChange(index, 'manufacturer', opt);
                                        setAutocompleteState({
                                          itemIndex: null,
                                          field: null,
                                          options: [],
                                        });
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-teal-50 text-slate-800"
                                    >
                                      {opt}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                          <ScanVerifiedChip show={isScanSourced(item.fieldSources?.manufacturer)} label={t('wizard.scanChip')} />
                        </div>
                        <div className="space-y-1">
                          <Input
                            id={`item-${index}-batchNumber`}
                            label={t('wizard.step1.batchLabel')}
                            placeholder={t('wizard.step1.batchPlaceholder')}
                            value={item.batchNumber}
                            onChange={(e) =>
                              handleItemFieldChange(index, 'batchNumber', e.target.value.toUpperCase())
                            }
                            required
                          />
                          <ScanVerifiedChip show={isScanSourced(item.fieldSources?.batch)} label={t('wizard.scanChip')} />
                        </div>
                        <div className="space-y-1">
                          <MonthYearPicker
                            label={t('wizard.step1.expiryLabel')}
                            value={item.expiryDate}
                            onChange={(val) => handleItemFieldChange(index, 'expiryDate', val)}
                            required
                          />
                          <ScanVerifiedChip show={isScanSourced(item.fieldSources?.expiry)} label={t('wizard.scanChip')} />
                        </div>
                        <div className="space-y-1">
                          <MonthYearPicker
                            label={t('wizard.step1.mfgDateLabel')}
                            value={item.manufacturingDate || ''}
                            onChange={(val) =>
                              handleItemFieldChange(index, 'manufacturingDate', val)
                            }
                            minYear={new Date().getFullYear() - 8}
                            maxYear={new Date().getFullYear()}
                          />
                          <ScanVerifiedChip
                            show={isScanSourced(item.fieldSources?.manufacturing)}
                            label={t('wizard.scanChip')}
                          />
                        </div>
                      </div>

                      {/* Quantity, Unit & Units Per Pack */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div
                          className={`space-y-1 ${
                            item._ocrFillSummary && (!item.quantity || Number(item.quantity) < 1)
                              ? 'p-2.5 -m-1 rounded-xl border-2 border-amber-400 bg-amber-50/40'
                              : ''
                          }`}
                        >
                          <Input
                            id={`item-${index}-quantity`}
                            type="number"
                            label={t('wizard.step1.quantityLabel')}
                            placeholder={t('wizard.step1.quantityPlaceholder')}
                            min={1}
                            value={item.quantity}
                            onChange={(e) => handleItemFieldChange(index, 'quantity', e.target.value)}
                            required
                          />
                          <p className="text-[11px] text-amber-800 font-medium">
                            {t('wizard.step1.enterYourselfHint')}
                          </p>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-text-heading mb-1.5">
                            {t('wizard.step1.unitLabel')}
                          </label>
                          <select
                            aria-label={t('wizard.step1.unitLabel')}
                            value={item.unit}
                            onChange={(e) => handleItemFieldChange(index, 'unit', e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-slate-200 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                          >
                            {MEDICINE_UNIT_IDS.map((uid) => (
                              <option key={uid} value={uid}>
                                {t(`wizard.units.${uid}`)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Input
                            type="number"
                            label={t('wizard.step1.unitsPerPackLabel')}
                            placeholder={t('wizard.step1.unitsPerPackPlaceholder')}
                            value={item.unitsPerPack || ''}
                            onChange={(e) =>
                              handleItemFieldChange(index, 'unitsPerPack', e.target.value)
                            }
                          />
                          <ScanVerifiedChip show={isScanSourced(item.fieldSources?.unitsPerPack)} label={t('wizard.scanChip')} />
                        </div>
                      </div>

                      {/* Medicine Type Selector Chips */}
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          <label className="block text-xs font-semibold text-text-heading">
                            {t('wizard.step1.dosageFormLabel')}
                          </label>
                          <ScanVerifiedChip show={isScanSourced(item.fieldSources?.medicineType)} label={t('wizard.scanChip')} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {MEDICINE_TYPE_IDS.map((tid) => (
                            <button
                              key={tid}
                              type="button"
                              onClick={() => handleItemFieldChange(index, 'medicineType', tid)}
                              className={`px-3 py-1.5 text-xs rounded-xl font-medium border transition-colors ${
                                item.medicineType === tid
                                  ? 'bg-teal-700 text-white border-teal-700 shadow-sm'
                                  : 'bg-white text-text-body border-slate-200 hover:border-teal-300'
                              } ${tid === 'injection' ? 'border-rose-200 text-rose-700' : ''}`}
                            >
                              {t(`wizard.types.${tid}`)}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Optional Therapeutic Category (broad advisory class, editable) */}
                      {categoriesEnabled && (() => {
                        const serverMatch =
                          autocompleteState.itemIndex === index &&
                          autocompleteState.suggestedCategory?.category
                            ? autocompleteState.suggestedCategory
                            : null;
                        const localMatch = suggestCategoryClient({
                          name: item.name,
                          genericName: item.genericName,
                        });
                        const suggestedCat = localMatch?.category || serverMatch?.category || null;

                        return (
                          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label
                                htmlFor={`item-category-select-${index}`}
                                className="text-xs font-semibold text-text-heading"
                              >
                                {t('wizard.step1.categoryLabel')}
                              </label>
                              {item.category && (
                                <span
                                  data-testid={`item-category-source-${index}`}
                                  className="text-[11px] text-slate-600 font-medium"
                                >
                                  {item.categorySource === 'suggested'
                                    ? t('wizard.step1.categorySourceSuggested')
                                    : t('wizard.step1.categorySourceManual')}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                id={`item-category-select-${index}`}
                                data-testid={`item-category-select-${index}`}
                                value={item.category || ''}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setItems((prev) => {
                                    const copy = [...prev];
                                    const current = copy[index];
                                    if (!current) return prev;
                                    copy[index] = {
                                      ...current,
                                      category: nextVal,
                                      categorySource: nextVal ? 'manual' : null,
                                    };
                                    return copy;
                                  });
                                }}
                                className="flex-1 min-w-[200px] px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:border-teal-600 outline-none"
                              >
                                <option value="">{t('wizard.step1.categoryNone')}</option>
                                {THERAPEUTIC_CATEGORY_ARRAY.map((catId) => (
                                  <option key={catId} value={catId}>
                                    {t(`common:categories.${catId}`)}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {suggestedCat && (
                              <div
                                data-testid={`item-category-suggestion-${index}`}
                                className="flex flex-wrap items-center gap-2 pt-0.5 text-xs"
                              >
                                <AssistHint
                                  variant="suggestion"
                                  label={t('wizard.step1.categorySuggestedChip', {
                                    category: t(`common:categories.${suggestedCat}`),
                                  })}
                                />
                                {item.category !== suggestedCat && (
                                  <button
                                    type="button"
                                    data-testid={`item-category-apply-${index}`}
                                    onClick={() => {
                                      setItems((prev) => {
                                        const copy = [...prev];
                                        const current = copy[index];
                                        if (!current) return prev;
                                        copy[index] = {
                                          ...current,
                                          category: suggestedCat,
                                          categorySource: 'suggested',
                                        };
                                        return copy;
                                      });
                                    }}
                                    className="px-2.5 py-1 rounded-full bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold transition-colors"
                                  >
                                    {t('wizard.step1.useSuggestedCategory')}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Packaging Condition Selection Cards */}
                      <div
                        id={`item-${index}-packagingCondition`}
                        tabIndex={-1}
                        className={
                          item._ocrFillSummary && !item.packagingCondition
                            ? 'p-3 rounded-2xl border-2 border-amber-400 bg-amber-50/40'
                            : ''
                        }
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <label className="block text-xs font-semibold text-text-heading">
                            {t('wizard.step1.packagingLabel')} <span className="text-rose-500">*</span>
                          </label>
                          <span className="text-[11px] font-medium text-amber-800">
                            {t('wizard.step1.enterYourselfHint')}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {PACKAGING_CONDITION_DEFS.map((cond) => {
                            const isSelected = item.packagingCondition === cond.id;
                            return (
                              <button
                                key={cond.id}
                                type="button"
                                onClick={() =>
                                  handleItemFieldChange(index, 'packagingCondition', cond.id)
                                }
                                className={`text-left p-3 rounded-2xl border cursor-pointer transition-colors ${
                                  isSelected
                                    ? cond.accepted
                                      ? 'bg-teal-50/70 border-teal-600 ring-1 ring-teal-600'
                                      : 'bg-rose-50/70 border-rose-500 ring-1 ring-rose-500'
                                    : 'bg-white border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                <div className="flex items-center justify-between mb-0.5">
                                  <span className="text-xs font-semibold text-text-heading">
                                    {t(`wizard.packaging.${cond.id}Label`)}
                                  </span>
                                  {cond.accepted ? (
                                    <Badge color="success">{t('wizard.packaging.eligibleBadge')}</Badge>
                                  ) : (
                                    <Badge color="danger">{t('wizard.packaging.rejectedBadge')}</Badge>
                                  )}
                                </div>
                                <p className="text-xs text-text-muted">{t(`wizard.packaging.${cond.id}Desc`)}</p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Storage Condition */}
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-text-heading mb-1.5">
                          {t('wizard.step1.storageLabel')}
                        </label>
                        <select
                          aria-label={t('wizard.step1.storageLabel')}
                          value={item.storageCondition}
                          onChange={(e) =>
                            handleItemFieldChange(index, 'storageCondition', e.target.value)
                          }
                          className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-slate-200 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                        >
                          {STORAGE_CONDITION_IDS.map((sid) => (
                            <option key={sid} value={sid}>
                              {t(`wizard.storage.${sid}`)}
                            </option>
                          ))}
                        </select>
                        <ScanVerifiedChip
                          show={isScanSourced(item.fieldSources?.storageCondition)}
                          label={t('wizard.scanChip')}
                        />
                      </div>

                      {/* Storage Notes & Rx Toggle */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                        <div className="sm:col-span-2">
                          <Input
                            label={t('wizard.step1.storageHistoryLabel')}
                            placeholder={t('wizard.step1.storageHistoryPlaceholder')}
                            value={item.storageHistory}
                            onChange={(e) =>
                              handleItemFieldChange(index, 'storageHistory', e.target.value)
                            }
                          />
                        </div>

                        <div className="pt-4 space-y-1">
                          <label className="flex items-center gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={item.isPrescriptionOnly}
                              onChange={(e) =>
                                handleItemFieldChange(index, 'isPrescriptionOnly', e.target.checked)
                              }
                              className="rounded text-primary-700 focus:ring-teal-500 w-4 h-4"
                            />
                            <span className="text-xs font-semibold text-text-heading">
                              {t('wizard.step1.rxLabel')}
                            </span>
                          </label>
                          <ScanVerifiedChip
                            show={isScanSourced(item.fieldSources?.isPrescriptionOnly)}
                            label={t('wizard.scanChip')}
                          />
                        </div>
                      </div>

                      {dupWarningEnabled && (() => {
                        const sig = `${index}:${String(item.name || '').trim()}|${String(item.batchNumber || '').trim()}|${String(item.expiryDate || '').trim()}`;
                        const srv = serverDupWarnings[index] || null;
                        const loc = localDraftWarnings[index] || null;
                        const isDismissed = Boolean(dismissedDupSigs[sig]);
                        const showSrv = srv && (srv.level === 'exact' || !isDismissed);
                        const showLoc = loc && !isDismissed;
                        if (!showSrv && !showLoc) return null;
                        return (
                          <DuplicateWarningNotice
                            serverWarning={showSrv ? srv : null}
                            localWarning={showLoc ? loc : null}
                            onFocusDraftItem={(otherIdx) => setExpandedIndex(otherIdx)}
                            onContinueAnyway={() =>
                              setDismissedDupSigs((prev) => ({ ...prev, [sig]: true }))
                            }
                          />
                        );
                      })()}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* STEP 2: PHOTO UPLOAD */}
      {activeStep === 1 && (
        <div className="space-y-6">
          <Card className="p-4 bg-teal-50/50 border border-teal-200 text-xs text-teal-900 flex items-start gap-3">
            <Camera size={18} className="text-teal-700 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{t('wizard.step2.guidelinesTitle')}</p>
              <p className="text-xs text-teal-800 leading-relaxed mt-0.5">
                {t('wizard.step2.guidelinesDesc', { max: config.maxPhotos })}
              </p>
            </div>
          </Card>

          <div className="space-y-6">
            {items.map((item, itemIdx) => (
              <Card key={item._id || item._tempId} className="p-5 border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
                  <div>
                    <span className="text-xs font-semibold text-text-heading">
                      #{itemIdx + 1} {item.name}
                    </span>
                    <p className="text-xs text-text-muted">
                      {t('wizard.step2.photosCount', {
                        batch: item.batchNumber,
                        count: item.photos?.length || 0,
                        max: config.maxPhotos,
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(item.photos?.length || 0) >= 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleScanAllItemPhotos(itemIdx)}
                        className="text-xs min-h-[36px]"
                      >
                        <ScanText size={13} />
                        {t('wizard.step2.scanAllPhotos')}
                      </Button>
                    )}
                    {(item.photos?.length || 0) >= 1 ? (
                      <Badge color="success">{t('wizard.step2.photoAttached')}</Badge>
                    ) : (
                      <Badge color="danger">{t('wizard.step2.photoRequired')}</Badge>
                    )}
                  </div>
                </div>

                {/* Dropzone area */}
                {(item.photos?.length || 0) < config.maxPhotos && (
                  <div className="mb-4">
                    <DropzoneItem
                      onFileSelect={(file) => handlePhotoUpload(itemIdx, file)}
                      disabled={saving || !isOnline}
                    />
                    {imageQualityEnabled && (
                      <div
                        className="mt-2 min-h-[44px] flex items-center"
                        data-testid={`quality-slot-${itemIdx}`}
                      >
                        {pendingQualityByItem[itemIdx] ? (
                          <ImageQualityNotice
                            issues={pendingQualityByItem[itemIdx].issues}
                            onRetake={() => {
                              setPendingQualityByItem((prev) => {
                                const next = { ...prev };
                                delete next[itemIdx];
                                return next;
                              });
                            }}
                            onUseAnyway={async () => {
                              const pendingFile = pendingQualityByItem[itemIdx]?.file;
                              setPendingQualityByItem((prev) => {
                                const next = { ...prev };
                                delete next[itemIdx];
                                return next;
                              });
                              if (pendingFile) {
                                await performPhotoUpload(itemIdx, pendingFile);
                              }
                            }}
                          />
                        ) : checkingQualityByItem[itemIdx] ? (
                          <p className="text-[11px] text-text-muted">{t('imageQuality.checking')}</p>
                        ) : (
                          <p className="text-[11px] text-text-muted">{t('imageQuality.readyHint')}</p>
                        )}
                      </div>
                    )}
                    {!isOnline && (
                      <p className="mt-1.5 text-xs text-amber-800 font-medium" data-testid="offline-upload-note">
                        {t('common:pwa.offlineActionDisabled')}
                      </p>
                    )}
                  </div>
                )}

                {/* Uploaded thumbnails */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {item.photos?.map((photo) => {
                    const blobUrl = photoBlobMap[photo._id];
                    return (
                      <div
                        key={photo._id}
                        className="relative group rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 aspect-video flex items-center justify-center"
                      >
                        {blobUrl ? (
                          <img
                            src={blobUrl}
                            alt={photo.originalName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="p-4 text-center">
                            <Spinner size="sm" />
                            <p className="text-xs text-text-muted mt-1">{t('wizard.step2.loadingPhoto')}</p>
                          </div>
                        )}

                        {imageQualityEnabled &&
                          Array.isArray(photo.qualityFlags) &&
                          photo.qualityFlags.length > 0 && (
                            <span
                              className="pointer-events-none absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-amber-100/95 text-amber-900 border border-amber-300 text-[10px] font-medium shadow-sm"
                              title={photo.qualityFlags
                                .map((flag) => t(`imageQuality.issues.${flag}`, { defaultValue: flag }))
                                .join(' ')}
                            >
                              {t('imageQuality.flaggedChip')}
                            </span>
                          )}

                        {/* Overlay Actions */}
                        <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex flex-wrap items-center justify-center gap-1.5 p-1">
                          {blobUrl && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleReadUploadedPhoto(itemIdx, photo, blobUrl)}
                                className="px-2 py-1 rounded-full bg-teal-600 text-white text-[11px] font-medium hover:bg-teal-700 inline-flex items-center gap-1"
                                title={t('wizard.step2.readDetailsTitle')}
                              >
                                <ScanText size={12} />
                                {t('wizard.step2.readDetailsBtn')}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxState({
                                    isOpen: true,
                                    src: blobUrl,
                                    title: `${item.name} - ${photo.originalName}`,
                                  })
                                }
                                className="p-1.5 rounded-full bg-white/90 text-slate-800 hover:bg-white"
                                title={t('wizard.step2.viewPhotoTitle')}
                              >
                                <Eye size={13} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePhotoDelete(itemIdx, photo._id)}
                            className="p-1.5 rounded-full bg-rose-600 text-white hover:bg-rose-700"
                            title={t('wizard.step2.deletePhotoTitle')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* STEP 3: PICKUP LOCATION & CONTACT */}
      {activeStep === 2 && (
        <Card className="p-6 bg-white border border-slate-200 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-heading font-semibold text-text-heading">
                {t('wizard.step3.title')}
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                {t('wizard.step3.subtitle')}
              </p>
            </div>
            {lastPinAddress && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleApplyPinAddress}
                className="min-h-[36px] text-xs whitespace-nowrap self-start sm:self-auto"
              >
                {t('wizard.step3.updateFromPin')}
              </Button>
            )}
          </div>

          {pinMismatch && lastPinAddress && (
            <div
              role="status"
              data-testid="pin-address-mismatch-chip"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-950"
            >
              <span className="inline-flex items-center gap-1.5 font-medium">
                <AlertTriangle size={14} className="text-amber-600 shrink-0" aria-hidden="true" />
                <span>{t('wizard.step3.pinMismatch')}</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleApplyPinAddress}
                className="min-h-[36px] text-xs bg-white border-amber-300 text-amber-900 hover:bg-amber-100/60 self-start sm:self-auto"
              >
                {t('wizard.step3.updateFromPin')}
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Input
                label={t('wizard.step3.line1Label')}
                placeholder={t('wizard.step3.line1Placeholder')}
                value={pickupAddress.line1}
                onChange={(e) => handlePickupFieldChange('line1', e.target.value)}
                required
              />
            </div>

            <Input
              label={t('wizard.step3.areaLabel')}
              placeholder={t('wizard.step3.areaPlaceholder')}
              maxLength={80}
              value={pickupAddress.area || ''}
              onChange={(e) => handlePickupFieldChange('area', e.target.value)}
            />

            <div>
              <Input
                label={t('wizard.step3.cityLabel')}
                placeholder={t('wizard.step3.cityPlaceholder')}
                list="donate-city-suggestions"
                value={pickupAddress.city}
                onChange={(e) => handlePickupFieldChange('city', e.target.value)}
                required
              />
              <datalist id="donate-city-suggestions">
                {CITY_SUGGESTIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <Input
              label={t('wizard.step3.districtLabel')}
              placeholder={t('wizard.step3.districtPlaceholder')}
              maxLength={80}
              value={pickupAddress.district || ''}
              onChange={(e) => handlePickupFieldChange('district', e.target.value)}
            />

            <div>
              <label
                htmlFor="pickup-state-select"
                className="block text-xs font-semibold text-text-heading mb-1.5"
              >
                {t('wizard.step3.stateLabel')} <span className="text-rose-500">*</span>
              </label>
              <select
                id="pickup-state-select"
                aria-label={t('wizard.step3.stateAria')}
                value={pickupAddress.state}
                onChange={(e) => handlePickupFieldChange('state', e.target.value)}
                required
                className="w-full min-h-[42px] px-3 py-2 text-xs rounded-xl bg-white border border-slate-200 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="">{t('wizard.step3.selectState')}</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label={t('wizard.step3.pincodeLabel')}
              placeholder={t('wizard.step3.pincodePlaceholder')}
              maxLength={6}
              inputMode="numeric"
              value={pickupAddress.pincode}
              onChange={(e) =>
                handlePickupFieldChange('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              required
            />

            <Input
              label={t('wizard.step3.phoneLabel')}
              placeholder={t('wizard.step3.phonePlaceholder')}
              maxLength={10}
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              required
            />

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-text-heading mb-1.5">
                {t('wizard.step3.timeSlotLabel')}
              </label>
              <select
                aria-label={t('wizard.step3.timeSlotAria')}
                value={preferredTimeSlot}
                onChange={(e) => setPreferredTimeSlot(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-slate-200 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
              >
                {TIME_SLOT_DEFS.map((slot) => (
                  <option key={slot.value} value={slot.value}>
                    {t(`wizard.timeSlots.${slot.key}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <Input
                label={t('wizard.step3.notesLabel')}
                placeholder={t('wizard.step3.notesPlaceholder')}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          {/* Interactive Pickup Map Picker (Google Maps with Leaflet backup) */}
          <div>
            <div className="text-xs font-semibold text-text-heading mb-1.5 flex items-center justify-between">
              <span>
                {t('wizard.step3.pinLocationLabel')} <span className="text-rose-500">*</span>
              </span>
              {location && (
                <span className="text-xs font-mono text-teal-800">
                  {t('wizard.step3.coordsFormat', {
                    lat: location.lat.toFixed(4),
                    lng: location.lng.toFixed(4),
                  })}
                </span>
              )}
            </div>
            <LocationPickerSwitch
              value={location}
              onChange={(newLoc) => setLocation(newLoc)}
              onAddressResolved={handlePinAddressResolved}
            />
          </div>
        </Card>
      )}

      {/* STEP 4: REVIEW & DECLARATIONS */}
      {activeStep === 3 && (
        <div className="space-y-6">
          {/* Summary Card */}
          <Card className="p-6 bg-white border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-heading font-semibold text-text-heading">
                {t('wizard.step4.summaryTitle')}
              </h3>
              <Badge color="info">{t('wizard.step4.medicinesCount', { count: items.length })}</Badge>
            </div>

            {/* Warnings Alert if any items will be rejected */}
            {itemsWithWarningsCount > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                <p className="font-semibold text-amber-800 flex items-center gap-1.5">
                  <AlertTriangle size={14} className="text-amber-600 flex-shrink-0" />
                  <span>
                    {t('wizard.step4.noticeTitle', {
                      warnCount: itemsWithWarningsCount,
                      total: items.length,
                    })}
                  </span>
                </p>
                <p className="text-amber-700 text-xs">
                  {t('wizard.step4.noticeDesc')}
                </p>
              </div>
            )}

            {/* Medicines List Summary */}
            <div className="space-y-3">
              {items.map((item, idx) => {
                const warnings = getClientSideWarnings(item);
                return (
                  <div
                    key={item._id || idx}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-text-heading">{item.name}</p>
                      <p className="text-xs text-text-muted mt-0.5">
                        {t('wizard.step4.itemSummaryLine', {
                          batch: item.batchNumber,
                          expiry: item.expiryDate,
                          qty: item.quantity,
                          unit: item.unit,
                        })}
                      </p>
                      {warnings.length > 0 && (
                        <p className="text-xs text-rose-600 font-semibold mt-1">
                          {t('wizard.step4.warningPrefix', { text: warnings[0].text })}
                        </p>
                      )}
                    </div>
                    <div className="text-right flex-shrink-0">
                      {getShelfLifeChip(item.expiryDate)}
                      <p className="text-xs text-text-muted mt-1">
                        {t('wizard.step4.photoCountLine', { count: item.photos?.length || 0 })}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pickup Location Preview */}
            <div className="p-4 rounded-2xl bg-teal-50/40 border border-teal-100 text-xs space-y-3">
              <div>
                <p className="font-semibold text-teal-900 mb-1">{t('wizard.step4.pickupInfoTitle')}</p>
                <p className="text-text-body">
                  {[
                    pickupAddress.line1,
                    pickupAddress.area,
                    pickupAddress.city,
                    pickupAddress.district
                      ? t('detail.districtSuffix', { district: pickupAddress.district })
                      : '',
                    pickupAddress.state,
                  ]
                    .filter(Boolean)
                    .join(', ')}{' '}
                  {pickupAddress.pincode ? `- ${pickupAddress.pincode}` : ''}
                </p>
                <p className="text-xs text-text-muted mt-1">
                  {t('wizard.step4.phoneWindowLine', {
                    phone: contactPhone,
                    window: preferredTimeSlot,
                  })}
                </p>
              </div>
              {location && (
                <PreviewSwitch
                  value={location}
                  height="h-44"
                  title={t('wizard.step4.pickupPreviewTitle')}
                />
              )}
            </div>
          </Card>

          {/* 4 Compliance Declarations */}
          <Card className="p-6 bg-white border border-slate-200 space-y-4">
            <div>
              <h3 className="text-sm font-heading font-semibold text-text-heading flex items-center gap-2">
                <CheckSquare size={16} className="text-teal-700" />
                <span>{t('wizard.step4.declarationsTitle')}</span>
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                {t('wizard.step4.declarationsSub')}
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <label className="flex items-start gap-3 p-3 rounded-2xl border border-slate-100 hover:bg-slate-50 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={declarations.sealedAndUnused}
                  onChange={(e) =>
                    setDeclarations((d) => ({ ...d, sealedAndUnused: e.target.checked }))
                  }
                  className="rounded text-primary-700 focus:ring-teal-500 w-4 h-4 mt-0.5"
                />
                <span className="text-text-body leading-relaxed">
                  {t('wizard.step4.decl1Before')}
                  <strong>{t('wizard.step4.decl1Bold')}</strong>
                  {t('wizard.step4.decl1After')}
                </span>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-2xl border border-slate-100 hover:bg-slate-50 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={declarations.storedProperly}
                  onChange={(e) =>
                    setDeclarations((d) => ({ ...d, storedProperly: e.target.checked }))
                  }
                  className="rounded text-primary-700 focus:ring-teal-500 w-4 h-4 mt-0.5"
                />
                <span className="text-text-body leading-relaxed">
                  {t('wizard.step4.decl2Before')}
                  <strong>{t('wizard.step4.decl2Bold')}</strong>
                  {t('wizard.step4.decl2After')}
                </span>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-2xl border border-slate-100 hover:bg-slate-50 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={declarations.notControlled}
                  onChange={(e) =>
                    setDeclarations((d) => ({ ...d, notControlled: e.target.checked }))
                  }
                  className="rounded text-primary-700 focus:ring-teal-500 w-4 h-4 mt-0.5"
                />
                <span className="text-text-body leading-relaxed">
                  {t('wizard.step4.decl3Before')}
                  <strong>{t('wizard.step4.decl3Bold')}</strong>
                  {t('wizard.step4.decl3After')}
                </span>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-2xl border border-slate-100 hover:bg-slate-50 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={declarations.genuineInfo}
                  onChange={(e) =>
                    setDeclarations((d) => ({ ...d, genuineInfo: e.target.checked }))
                  }
                  className="rounded text-primary-700 focus:ring-teal-500 w-4 h-4 mt-0.5"
                />
                <span className="text-text-body leading-relaxed">
                  {t('wizard.step4.decl4Before')}
                  <strong>{t('wizard.step4.decl4Bold')}</strong>
                  {t('wizard.step4.decl4After')}
                </span>
              </label>
            </div>

            {/* Platform legal disclaimer */}
            <p className="text-xs text-text-muted leading-relaxed pt-2 border-t border-slate-100">
              <strong>{t('wizard.step4.complianceTitle')}</strong> {t('wizard.step4.complianceBody')}
            </p>
          </Card>
        </div>
      )}

      {/* Navigation & Action Bar */}
      <div className="flex items-center justify-between pt-4 border-t border-slate-200">
        {activeStep > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={handlePrev}
            disabled={saving || submitting}
            className="text-xs"
          >
            <ArrowLeft size={14} className="mr-1.5" />
            <span>{t('wizard.nav.back')}</span>
          </Button>
        ) : (
          <div />
        )}

        {activeStep < 3 ? (
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={handleNext}
            disabled={saving || !isOnline}
            className="text-xs font-semibold"
          >
            {saving ? (
              <>
                <Spinner size="xs" />
                <span className="ml-1.5">{t('wizard.nav.autosaving')}</span>
              </>
            ) : (
              <>
                <span>{t('wizard.nav.nextStep')}</span>
                <ArrowRight size={14} className="ml-1.5" />
              </>
            )}
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => setSubmitConfirmOpen(true)}
            disabled={
              !isOnline ||
              submitting ||
              !declarations.sealedAndUnused ||
              !declarations.storedProperly ||
              !declarations.notControlled ||
              !declarations.genuineInfo
            }
            className="text-xs font-semibold bg-teal-700 hover:bg-teal-800"
          >
            {submitting ? (
              <>
                <Spinner size="xs" />
                <span className="ml-1.5">{t('wizard.nav.screeningItems')}</span>
              </>
            ) : (
              <>
                <ShieldCheck size={15} className="mr-1.5" />
                <span>{t('wizard.nav.submitDonation')}</span>
              </>
            )}
          </Button>
        )}
      </div>

      {/* Confirmation Modal */}
      <Modal
        isOpen={submitConfirmOpen}
        onClose={() => setSubmitConfirmOpen(false)}
        title={t('wizard.nav.confirmTitle')}
      >
        <div className="space-y-4 text-xs text-text-body">
          <p>
            {t('wizard.nav.confirmDescBefore')}
            <strong>{t('wizard.nav.confirmCount', { count: items.length })}</strong>
            {t('wizard.nav.confirmDescAfter')}
          </p>
          <p className="text-text-muted">
            {t('wizard.nav.confirmSub')}
          </p>
          <div className="flex justify-end gap-2 pt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSubmitConfirmOpen(false)}
              disabled={submitting}
            >
              {t('wizard.nav.reviewDetails')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleFinalSubmit}
              disabled={submitting || !isOnline}
              className="font-semibold"
            >
              {submitting ? t('wizard.nav.screening') : t('wizard.nav.submitDonation')}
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

      {/* Lazy-loaded OCR scanner modal (loads tesseract.js only when opened) */}
      {ocrScanner.open && (
        <Suspense fallback={null}>
          <OcrScanPanel
            open={ocrScanner.open}
            onClose={() =>
              setOcrScanner((prev) => ({
                ...prev,
                open: false,
                initialFile: null,
                initialFiles: null,
              }))
            }
            onApply={handleOcrApply}
            existingValues={{
              name: items[ocrScanner.itemIndex]?.name || '',
              genericName: items[ocrScanner.itemIndex]?.genericName || '',
              manufacturer: items[ocrScanner.itemIndex]?.manufacturer || '',
              medicineType: items[ocrScanner.itemIndex]?.medicineType || 'tablet',
              unitsPerPack: items[ocrScanner.itemIndex]?.unitsPerPack || '',
              unit: items[ocrScanner.itemIndex]?.unit || 'strip',
              storageCondition:
                items[ocrScanner.itemIndex]?.storageCondition || 'room_temperature',
              isPrescriptionOnly: Boolean(
                items[ocrScanner.itemIndex]?.isPrescriptionOnly
              ),
              dirtyFields: items[ocrScanner.itemIndex]?._dirtyFields || {},
              expiryDate: items[ocrScanner.itemIndex]?.expiryDate || '',
              manufacturingDate:
                items[ocrScanner.itemIndex]?.manufacturingDate || '',
              batchNumber: items[ocrScanner.itemIndex]?.batchNumber || '',
            }}
            config={config}
            initialFile={ocrScanner.initialFile}
            initialFiles={ocrScanner.initialFiles}
            allowAttachAsMedicinePhoto={ocrScanner.allowAttach}
            itemLabel={
              items[ocrScanner.itemIndex]?.name?.trim() ||
              t('wizard.result.itemFallback', { num: ocrScanner.itemIndex + 1 })
            }
          />
        </Suspense>
      )}
    </div>
  );
}

// Sub-component: Item Dropzone
function DropzoneItem({ onFileSelect, disabled }) {
  const { t } = useTranslation('donor');
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: {
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp'],
    },
    maxSize: 5 * 1024 * 1024,
    multiple: false,
    disabled,
    onDrop: (acceptedFiles) => {
      if (acceptedFiles.length > 0) {
        onFileSelect(acceptedFiles[0]);
      }
    },
    onDropRejected: (fileRejections) => {
      const err = fileRejections[0]?.errors[0];
      if (err?.code === 'file-too-large') {
        toast.error(t('wizard.step2.fileTooLarge'));
      } else {
        toast.error(t('wizard.step2.invalidImageType'));
      }
    },
  });

  return (
    <div
      {...getRootProps()}
      className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition-colors ${
        isDragActive
          ? 'border-teal-600 bg-teal-50/50'
          : 'border-slate-200 hover:border-teal-400 bg-slate-50/50 hover:bg-white'
      } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
    >
      <input {...getInputProps()} />
      <UploadCloud size={24} className="mx-auto text-teal-700 mb-1.5" />
      <p className="text-xs font-semibold text-text-heading">
        {t('wizard.step2.dropzoneTextBefore')}
        <span className="text-teal-700 underline">{t('wizard.step2.dropzoneBrowse')}</span>
      </p>
      <p className="text-xs text-text-muted mt-0.5">{t('wizard.step2.dropzoneMax')}</p>
    </div>
  );
}

