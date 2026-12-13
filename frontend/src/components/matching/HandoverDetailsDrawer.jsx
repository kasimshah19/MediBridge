import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage } from '../../utils/apiError';
import {
  Phone,
  Mail,
  Clock,
  ShieldCheck,
  Building2,
  User,
  Copy,
  Check,
  PackageCheck,
  Navigation,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Drawer from '../ui/Drawer';
import Spinner from '../ui/Spinner';
import DistanceBadge from './DistanceBadge';
import PreviewSwitch from '../maps/PreviewSwitch';
import { toLatLng, buildGoogleMapsDirectionsUrl } from '../maps/indiaGeo';
import { getHandoverDetails, getClaimById } from '../../api/claim.api';

export default function HandoverDetailsDrawer({
  isOpen,
  onClose,
  claimId,
  userRole = 'donor',
  pickupCoordinates = null,
}) {
  const { t } = useTranslation('common');
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState(null);
  const [resolvedPickupCoords, setResolvedPickupCoords] = useState(() => toLatLng(pickupCoordinates));
  const [copiedKey, setCopiedKey] = useState(null);

  useEffect(() => {
    setResolvedPickupCoords(toLatLng(pickupCoordinates));
  }, [pickupCoordinates]);

  useEffect(() => {
    if (isOpen && claimId) {
      loadDetails();
    } else {
      setDetails(null);
    }
  }, [isOpen, claimId]);

  const loadDetails = async () => {
    setLoading(true);
    try {
      const passedCoords = toLatLng(pickupCoordinates);
      const [detailsRes, claimRes] = await Promise.all([
        getHandoverDetails(claimId),
        passedCoords ? Promise.resolve(null) : getClaimById(claimId).catch(() => null),
      ]);
      setDetails(detailsRes.data);
      const claimCoords = passedCoords || toLatLng(claimRes?.data?.claim?.donationId?.location);
      if (claimCoords) {
        setResolvedPickupCoords(claimCoords);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('matching.handoverDrawer.unlockError')));
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(t('matching.handoverDrawer.copiedToast'));
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('matching.handoverDrawer.title')}
      size="md"
    >
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3">
          <Spinner size="lg" />
          <span className="text-xs text-slate-500">{t('matching.handoverDrawer.unlocking')}</span>
        </div>
      ) : details ? (
        <div className="space-y-6 pb-6">
          {/* Privacy & Verification Banner */}
          <div className="bg-emerald-50 border border-emerald-200/80 rounded-xl p-3.5 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-700 flex-shrink-0 mt-0.5" />
            <div className="text-xs">
              <h4 className="font-semibold text-emerald-950">{t('matching.handoverDrawer.confirmedTitle')}</h4>
              <p className="text-emerald-800 mt-0.5 leading-relaxed">
                {t('matching.handoverDrawer.confirmedDesc')}
              </p>
              <div className="mt-2 flex items-center gap-3 text-xs font-mono text-emerald-900">
                <span>{t('matching.handoverDrawer.claimPrefix', { code: details.claimCode })}</span>
                <span>•</span>
                <DistanceBadge distanceKm={details.distanceKm} />
              </div>
            </div>
          </div>

          {/* Donor Pickup Section */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <User className="w-4 h-4 text-primary-700" />
              <h3 className="text-sm font-semibold text-slate-900">{t('matching.handoverDrawer.donorSection')}</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-text-muted block text-xs font-medium uppercase">{t('matching.handoverDrawer.nameLabel')}</span>
                <span className="font-semibold text-slate-800">{details.donor.name}</span>
              </div>

              <div>
                <span className="text-text-muted block text-xs font-medium uppercase">{t('matching.handoverDrawer.contactPhoneLabel')}</span>
                <div className="flex items-center gap-2 mt-0.5">
                  <a
                    href={`tel:${details.donor.phone}`}
                    className="font-semibold text-primary-700 hover:underline flex items-center gap-1"
                  >
                    <Phone className="w-3 h-3" />
                    {details.donor.phone}
                  </a>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(details.donor.phone, 'donor-phone')}
                    className="text-text-muted hover:text-slate-600 p-0.5"
                  >
                    {copiedKey === 'donor-phone' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {details.donor.pickupAddress && (
              <div className="pt-2 border-t border-slate-100 text-xs">
                <span className="text-text-muted block text-xs font-medium mb-1">{t('matching.handoverDrawer.pickupAddressLabel')}</span>
                <div className="flex items-start justify-between gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  <div className="space-y-0.5 text-slate-700">
                    <p className="font-medium">{details.donor.pickupAddress.line1}</p>
                    {details.donor.pickupAddress.area && (
                      <p className="text-slate-600">{details.donor.pickupAddress.area}</p>
                    )}
                    <p>
                      {[
                        details.donor.pickupAddress.city,
                        details.donor.pickupAddress.district
                          ? t('matching.handoverDrawer.districtSuffix', { district: details.donor.pickupAddress.district })
                          : '',
                        details.donor.pickupAddress.state,
                      ]
                        .filter(Boolean)
                        .join(', ')}{' '}
                      {details.donor.pickupAddress.pincode
                        ? `- ${details.donor.pickupAddress.pincode}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        [
                          details.donor.pickupAddress.line1,
                          details.donor.pickupAddress.area,
                          details.donor.pickupAddress.city,
                          details.donor.pickupAddress.district,
                          details.donor.pickupAddress.state,
                          details.donor.pickupAddress.pincode,
                        ]
                          .filter(Boolean)
                          .join(', '),
                        'donor-address'
                      )
                    }
                    className="text-text-muted hover:text-slate-600 p-1 flex-shrink-0"
                    title={t('matching.handoverDrawer.copyAddressTitle')}
                  >
                    {copiedKey === 'donor-address' ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {details.donor.pickupTimings && (
              <div className="flex items-center gap-1.5 text-xs text-slate-600 pt-1">
                <Clock className="w-3.5 h-3.5 text-text-muted" />
                <span>{t('matching.handoverDrawer.preferredTimings')} <strong>{details.donor.pickupTimings}</strong></span>
              </div>
            )}

            {resolvedPickupCoords && (
              <div className="pt-2 border-t border-slate-100">
                <PreviewSwitch
                  value={resolvedPickupCoords}
                  height="h-44"
                  title={t('matching.handoverDrawer.confirmedPickupMapTitle')}
                />
              </div>
            )}

            {(() => {
              const pickupText = details.donor.pickupAddress
                ? [
                    details.donor.pickupAddress.line1,
                    details.donor.pickupAddress.area,
                    details.donor.pickupAddress.city,
                    details.donor.pickupAddress.district,
                    details.donor.pickupAddress.state,
                    details.donor.pickupAddress.pincode,
                  ]
                    .filter(Boolean)
                    .join(', ')
                : '';
              const pickupDirUrl = buildGoogleMapsDirectionsUrl(resolvedPickupCoords || pickupText);
              return pickupDirUrl ? (
                <div className="pt-1">
                  <a
                    href={pickupDirUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:text-[#115E59] hover:underline"
                  >
                    <Navigation size={13} aria-hidden="true" />
                    <span>{t('matching.handoverDrawer.directionsPickup')}</span>
                  </a>
                </div>
              ) : null;
            })()}
          </div>

          {/* NGO Details Section */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900">{t('matching.handoverDrawer.receivingOrgSection')}</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-text-muted block text-xs font-medium uppercase">{t('matching.handoverDrawer.orgLabel')}</span>
                <span className="font-semibold text-slate-800">{details.organization.name}</span>
                {details.organization.registrationNumber && (
                  <span className="text-xs text-slate-500 block font-mono">
                    {t('matching.handoverDrawer.regPrefix', { reg: details.organization.registrationNumber })}
                  </span>
                )}
              </div>

              <div>
                <span className="text-text-muted block text-xs font-medium uppercase">{t('matching.handoverDrawer.contactPersonLabel')}</span>
                <span className="font-semibold text-slate-800">{details.organization.contactPerson}</span>
              </div>

              <div>
                <span className="text-text-muted block text-xs font-medium uppercase">{t('matching.handoverDrawer.phoneLabel')}</span>
                <div className="flex items-center gap-2 mt-0.5">
                  <a
                    href={`tel:${details.organization.phone}`}
                    className="font-semibold text-blue-600 hover:underline flex items-center gap-1"
                  >
                    <Phone className="w-3 h-3" />
                    {details.organization.phone}
                  </a>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(details.organization.phone, 'org-phone')}
                    className="text-text-muted hover:text-slate-600 p-0.5"
                  >
                    {copiedKey === 'org-phone' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <span className="text-text-muted block text-xs font-medium uppercase">{t('matching.handoverDrawer.emailLabel')}</span>
                <a
                  href={`mailto:${details.organization.email}`}
                  className="font-medium text-slate-700 hover:underline flex items-center gap-1 mt-0.5 truncate"
                >
                  <Mail className="w-3 h-3 text-text-muted flex-shrink-0" />
                  <span className="truncate">{details.organization.email}</span>
                </a>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 text-xs space-y-2">
              <div>
                <span className="text-text-muted block text-xs font-medium mb-1">{t('matching.handoverDrawer.officeAddressLabel')}</span>
                <p className="text-slate-700 font-medium">
                  {[
                    details.organization.address,
                    details.organization.area,
                    details.organization.city,
                    details.organization.district,
                    details.organization.state,
                  ]
                    .filter(Boolean)
                    .join(', ')}{' '}
                  {details.organization.pincode ? `- ${details.organization.pincode}` : ''}
                </p>
              </div>
              {(() => {
                const orgAddressStr = [
                  details.organization.address,
                  details.organization.area,
                  details.organization.city,
                  details.organization.district,
                  details.organization.state,
                  details.organization.pincode,
                ]
                  .filter(Boolean)
                  .join(', ');
                const orgDirUrl = buildGoogleMapsDirectionsUrl(orgAddressStr);
                return orgDirUrl ? (
                  <a
                    href={orgDirUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:text-[#115E59] hover:underline"
                  >
                    <Navigation size={13} aria-hidden="true" />
                    <span>{t('matching.handoverDrawer.directionsOrg')}</span>
                  </a>
                ) : null;
              })()}
            </div>
          </div>

          {/* Medicines Checklist for Handover */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-semibold text-slate-900">{t('matching.handoverDrawer.handoverMedicines')}</h3>
              </div>
              <span className="text-xs text-slate-500 font-medium">{t('matching.handoverDrawer.itemsCount', { count: details.items?.length || 0 })}</span>
            </div>

            <div className="divide-y divide-slate-100">
              {details.items?.map((item, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <h5 className="font-semibold text-slate-900">{item.name}</h5>
                    <p className="text-xs text-slate-500 font-mono">{t('matching.handoverDrawer.batchPrefix', { batch: item.batchNumber })}</p>
                  </div>
                  <div className="text-right">
                    <span className="font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                      {item.quantity} {item.unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}
