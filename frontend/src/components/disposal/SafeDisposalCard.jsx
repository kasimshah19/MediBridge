import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Recycle,
  MapPin,
  Clock,
  Phone,
  ExternalLink,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import Card from '../ui/Card';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import RadiusSelector from '../matching/RadiusSelector';
import DistanceBadge from '../matching/DistanceBadge';
import DisposalGuidanceCard from './DisposalGuidanceCard';
import usePublicConfig from '../../hooks/usePublicConfig';
import useOnlineStatus from '../../hooks/useOnlineStatus';
import { getPublicDisposalPoints, createDisposalRecord } from '../../api/disposal.api';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatDateIST } from '../../utils/format';

const DISPOSAL_METHODS = [
  'take_back_point',
  'pharmacy',
  'hospital',
  'municipal_collection',
  'other',
];

export default function SafeDisposalCard({ donation, onDisposed = null }) {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const isOnline = useOnlineStatus();

  const enabled = config?.features?.disposal !== false;
  const items = Array.isArray(donation?.items) ? donation.items : [];
  const eligibleItems = items.filter((item) =>
    ['rejected', 'expired'].includes(item.status)
  );
  const disposedItems = items.filter((item) => item.status === 'disposed');

  const coords = donation?.location?.coordinates || [];
  const hasDonationLocation =
    coords.length === 2 && Number.isFinite(coords[1]) && Number.isFinite(coords[0]);

  const [radiusKm, setRadiusKm] = useState(config?.defaultRadiusKm || 10);
  const [points, setPoints] = useState([]);
  const [pointsLoading, setPointsLoading] = useState(false);

  const [selectedIds, setSelectedIds] = useState(() => eligibleItems.map((i) => i._id));
  const [method, setMethod] = useState('take_back_point');
  const [disposalPointId, setDisposalPointId] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdRecord, setCreatedRecord] = useState(null);

  useEffect(() => {
    setSelectedIds(eligibleItems.map((i) => i._id));
    setConfirmed(false);
  }, [donation?._id, eligibleItems.length]);

  useEffect(() => {
    if (config?.defaultRadiusKm) {
      setRadiusKm(config.defaultRadiusKm);
    }
  }, [config?.defaultRadiusKm]);

  const fetchNearbyPoints = useCallback(async () => {
    if (!enabled || eligibleItems.length === 0) return;
    setPointsLoading(true);
    try {
      const params = { radiusKm, limit: 10 };
      if (hasDonationLocation) {
        params.lat = coords[1];
        params.lng = coords[0];
      } else if (donation?.pickupAddress?.city) {
        params.city = donation.pickupAddress.city;
      }
      const res = await getPublicDisposalPoints(params);
      setPoints(res?.data?.points || []);
    } catch {
      setPoints([]);
    } finally {
      setPointsLoading(false);
    }
  }, [enabled, eligibleItems.length, radiusKm, hasDonationLocation, coords[0], coords[1], donation?.pickupAddress?.city]);

  useEffect(() => {
    fetchNearbyPoints();
  }, [fetchNearbyPoints]);

  if (!enabled || (eligibleItems.length === 0 && disposedItems.length === 0)) {
    return null;
  }

  const toggleItem = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      toast.error(t('disposal.selfDeclare.selectItemErr'));
      return;
    }
    if (!confirmed) {
      toast.error(t('disposal.selfDeclare.confirmRequiredErr'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await createDisposalRecord({
        medicineIds: selectedIds,
        method,
        disposalPointId: disposalPointId || undefined,
        note: note.trim(),
        confirmed: true,
      });
      const rec = res?.data?.record || null;
      setCreatedRecord(rec);
      toast.success(
        t('disposal.selfDeclare.successToast', { code: rec?.recordCode || '' })
      );
      setConfirmed(false);
      setNote('');
      onDisposed?.(rec);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('disposal.selfDeclare.errorToast')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6 border border-neutral-900/10 bg-white space-y-5" data-testid="safe-disposal-card">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-900/8">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#F0FDFA] border border-[#0F766E]/20 text-[#0F766E] flex items-center justify-center shrink-0">
            <Recycle size={18} aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[#171717]">
                {t('disposal.donorCard.title')}
              </h3>
              <Badge color="neutral">{t('disposal.selfDeclaredBadge')}</Badge>
            </div>
            <p className="text-xs text-[#525252] mt-0.5">
              {t('disposal.donorCard.subtitle')}
            </p>
          </div>
        </div>

        <Link to="/disposal" className="shrink-0">
          <Button variant="outline" size="xs">
            <span>{t('disposal.donorCard.browseDirectoryBtn')}</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Button>
        </Link>
      </div>

      <DisposalGuidanceCard compact />

      {createdRecord && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              {t('disposal.selfDeclare.recordedHeading', {
                code: createdRecord.recordCode,
              })}
            </p>
            <p className="mt-0.5 text-emerald-800">
              {t('disposal.selfDeclare.recordedHint')}
            </p>
          </div>
        </div>
      )}

      {eligibleItems.length === 0 && disposedItems.length > 0 && (
        <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-neutral-900/10 text-xs text-[#404040] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" aria-hidden="true" />
          <span>
            {t('disposal.donorCard.allAlreadyDisposed', {
              count: disposedItems.length,
            })}
          </span>
        </div>
      )}

      {eligibleItems.length > 0 && (
        <>
          {/* Nearby take-back points section */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#525252]">
                {t('disposal.donorCard.nearbyPointsTitle')}
              </h4>
              <RadiusSelector value={radiusKm} onChange={setRadiusKm} />
            </div>

            {pointsLoading ? (
              <div className="py-4 flex justify-center">
                <Spinner size="sm" />
              </div>
            ) : points.length === 0 ? (
              <div className="rounded-xl bg-[#FAFAFA] border border-neutral-900/10 p-4 text-xs text-[#404040]">
                {t('disposal.emptyState')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {points.slice(0, 4).map((pt) => {
                  const lat = pt.location?.lat;
                  const lng = pt.location?.lng;
                  return (
                    <div
                      key={pt._id}
                      className="rounded-xl border border-neutral-900/10 p-3 bg-[#FAFAFA] space-y-1.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[#171717]">{pt.name}</span>
                        {pt.distanceKm != null && <DistanceBadge distanceKm={pt.distanceKm} />}
                      </div>
                      <p className="text-[#525252] flex items-center gap-1">
                        <MapPin size={12} className="shrink-0" aria-hidden="true" />
                        <span>
                          {pt.address}, {pt.city}
                        </span>
                      </p>
                      {pt.openingHours && (
                        <p className="text-[#525252] flex items-center gap-1">
                          <Clock size={12} className="shrink-0" aria-hidden="true" />
                          <span>{pt.openingHours}</span>
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#525252]">
                        <span>
                          {t('disposal.lastVerifiedLabel', {
                            date: formatDateIST(pt.lastVerifiedAt),
                          })}
                        </span>
                        <div className="flex items-center gap-2">
                          {pt.contact && (
                            <span className="inline-flex items-center gap-1">
                              <Phone size={11} aria-hidden="true" />
                              {pt.contact}
                            </span>
                          )}
                          {lat != null && lng != null && (
                            <a
                              href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#0F766E] font-medium hover:underline"
                            >
                              <span>{t('disposal.openInMaps')}</span>
                              <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Self-declaration form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-4 pt-4 border-t border-neutral-900/10"
          >
            <div>
              <span className="block text-xs font-semibold text-[#171717] mb-2">
                {t('disposal.selfDeclare.selectItemsLabel')}
              </span>
              <div className="space-y-1.5">
                {eligibleItems.map((item) => {
                  const checked = selectedIds.includes(item._id);
                  return (
                    <label
                      key={item._id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-neutral-900/10 bg-[#FAFAFA] text-xs cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItem(item._id)}
                          className="rounded border-slate-300 text-[#0F766E]"
                        />
                        <span className="font-medium text-[#171717] truncate">
                          {item.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#525252]">
                          {item.medicineId}
                        </span>
                      </span>
                      <Badge color={item.status === 'expired' ? 'danger' : 'warning'}>
                        {t(`statuses.${item.status}`, { defaultValue: item.status })}
                      </Badge>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor={`disposal-method-${donation._id}`}
                  className="block text-xs font-medium text-[#171717] mb-1"
                >
                  {t('disposal.selfDeclare.methodLabel')}
                </label>
                <select
                  id={`disposal-method-${donation._id}`}
                  aria-label={t('disposal.selfDeclare.methodLabel')}
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
                >
                  {DISPOSAL_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {t(`disposal.methods.${m}`)}
                    </option>
                  ))}
                </select>
              </div>

              {points.length > 0 && (
                <div>
                  <label
                    htmlFor={`disposal-point-${donation._id}`}
                    className="block text-xs font-medium text-[#171717] mb-1"
                  >
                    {t('disposal.selfDeclare.pointOptionalLabel')}
                  </label>
                  <select
                    id={`disposal-point-${donation._id}`}
                    aria-label={t('disposal.selfDeclare.pointOptionalLabel')}
                    value={disposalPointId}
                    onChange={(e) => setDisposalPointId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
                  >
                    <option value="">{t('disposal.selfDeclare.noneListedOption')}</option>
                    {points.map((pt) => (
                      <option key={pt._id} value={pt._id}>
                        {pt.name} ({pt.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor={`disposal-note-${donation._id}`}
                className="block text-xs font-medium text-[#171717] mb-1"
              >
                {t('disposal.selfDeclare.noteLabel')}
              </label>
              <textarea
                id={`disposal-note-${donation._id}`}
                rows={2}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('disposal.selfDeclare.notePlaceholder')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-900/15 bg-white text-[#171717]"
              />
              <p className="text-[11px] text-[#525252] mt-1">
                {t('disposal.selfDeclare.privacyHint')}
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#171717] cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#0F766E]"
              />
              <span>{t('disposal.selfDeclare.confirmCheckboxLabel')}</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-[#525252]">
                {t('disposal.selfDeclare.honestNote')}
              </span>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={submitting}
                disabled={!isOnline || submitting || selectedIds.length === 0 || !confirmed}
              >
                {t('disposal.selfDeclare.submitBtn')}
              </Button>
            </div>
          </form>
        </>
      )}
    </Card>
  );
}
