import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Images,
  ZoomIn,
  SlidersHorizontal,
  ExternalLink,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import Lightbox from '../ui/Lightbox';
import Button from '../ui/Button';
import RequestError from '../ui/RequestError';
import Skeleton from '../ui/Skeleton';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import { getAdminRiskSimilarPhotos, getAdminRiskPhotoBlob } from '../../api/risk.api';
import { getApiErrorMessage } from '../../utils/apiError';

const DUPLICATE_SIGNAL_CODES = new Set([
  'DUPLICATE_PHOTO_CROSS_ACCOUNT',
  'DUPLICATE_PHOTO_SAME_DONOR',
]);

function QualityChips({ flags, t }) {
  if (!Array.isArray(flags) || flags.length === 0) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
        {t('admin:risk.similarPhotos.qualityOk')}
      </span>
    );
  }
  return (
    <div className="flex flex-wrap gap-1">
      {flags.map((flag) => (
        <span
          key={flag}
          className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
        >
          {t(`pharmacist:verification.itemCard.qualityFlags.${flag}`, { defaultValue: flag })}
        </span>
      ))}
    </div>
  );
}

function PhotoFrame({ src, alt, onZoom, zoomLabel, emptyLabel }) {
  if (!src) {
    return (
      <div className="w-full h-36 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-[11px] text-slate-400">
        {emptyLabel}
      </div>
    );
  }
  return (
    <div className="relative group rounded-lg overflow-hidden border border-slate-200 bg-slate-950/5">
      <img src={src} alt={alt} className="w-full h-36 object-contain bg-slate-100" />
      <button
        type="button"
        onClick={onZoom}
        aria-label={zoomLabel}
        className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-neutral-900/80 hover:bg-neutral-900 text-white px-2 py-1 text-[11px] font-medium shadow-sm transition-colors"
      >
        <ZoomIn size={12} aria-hidden="true" />
        <span>{zoomLabel}</span>
      </button>
    </div>
  );
}

export default function SimilarPhotosPanel({ donationId, signals = [] }) {
  const { t } = useTranslation(['admin', 'common', 'pharmacist']);
  const { enabled: photoCompareEnabled } = useFeatureEnabled('photoCompare');

  const hasDuplicateSignal =
    Array.isArray(signals) && signals.some((s) => DUPLICATE_SIGNAL_CODES.has(s?.code));

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [blobUrls, setBlobUrls] = useState({});
  const [lightboxState, setLightboxState] = useState(null);
  const [activeCompareKey, setActiveCompareKey] = useState(null);
  const [sliderPos, setSliderPos] = useState(50);

  const loadMatches = useCallback(async () => {
    if (!photoCompareEnabled || !hasDuplicateSignal || !donationId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await getAdminRiskSimilarPhotos(donationId);
      setData(res?.data || null);
    } catch (err) {
      setError(getApiErrorMessage(err, t('admin:risk.similarPhotos.loadError')));
    } finally {
      setLoading(false);
    }
  }, [donationId, hasDuplicateSignal, photoCompareEnabled, t]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  useEffect(() => {
    let active = true;
    const createdUrls = [];

    const fetchAllBlobs = async () => {
      const matches = data?.matches || [];
      if (!matches.length) {
        setBlobUrls({});
        return;
      }

      const needed = new Map();
      for (const m of matches) {
        for (const p of [m.sourcePhoto, m.matchedPhoto]) {
          if (!p?.donationId || !p?.itemId || !p?.photoId) continue;
          const cacheKey = `${p.donationId}:${p.itemId}:${p.photoId}`;
          if (!needed.has(cacheKey)) {
            needed.set(cacheKey, p);
          }
        }
      }

      const entries = await Promise.all(
        Array.from(needed.entries()).map(async ([key, p]) => {
          try {
            const url = await getAdminRiskPhotoBlob(p.donationId, p.itemId, p.photoId);
            if (url) createdUrls.push(url);
            return [key, url];
          } catch {
            return [key, null];
          }
        })
      );

      if (active) {
        const nextMap = {};
        for (const [k, v] of entries) {
          if (v) nextMap[k] = v;
        }
        setBlobUrls(nextMap);
      } else {
        createdUrls.forEach((u) => URL.revokeObjectURL(u));
      }
    };

    fetchAllBlobs();

    return () => {
      active = false;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [data]);

  if (!photoCompareEnabled || !hasDuplicateSignal) {
    return null;
  }

  return (
    <section
      data-testid="similar-photos-section"
      aria-labelledby="similar-photos-heading"
      className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h3
            id="similar-photos-heading"
            className="text-sm font-semibold text-slate-900 flex items-center gap-1.5"
          >
            <Images size={16} className="text-amber-700 shrink-0" aria-hidden="true" />
            <span>{t('admin:risk.similarPhotos.title')}</span>
          </h3>
          <p className="text-xs text-slate-600 flex items-center gap-1">
            <Sparkles size={12} className="text-amber-700 shrink-0" aria-hidden="true" />
            <span>{t('admin:risk.similarPhotos.advisoryNote')}</span>
          </p>
        </div>
        {data && (
          <span className="text-[11px] font-medium px-2 py-1 rounded-full bg-white border border-amber-200 text-amber-900">
            {t('admin:risk.similarPhotos.matchCountBadge', {
              shown: data.matches?.length || 0,
              total: data.totalFound || 0,
              maxDist: data.phashMaxDistance ?? 8,
            })}
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      ) : error ? (
        <RequestError
          title={t('admin:risk.similarPhotos.loadErrorTitle')}
          message={error}
          onRetry={loadMatches}
        />
      ) : !data?.matches?.length ? (
        <p className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2.5">
          {t('admin:risk.similarPhotos.noneFound')}
        </p>
      ) : (
        <div className="space-y-3">
          {data.matches.map((match, idx) => {
            const srcKey = `${match.sourcePhoto.donationId}:${match.sourcePhoto.itemId}:${match.sourcePhoto.photoId}`;
            const dstKey = `${match.matchedPhoto.donationId}:${match.matchedPhoto.itemId}:${match.matchedPhoto.photoId}`;
            const srcUrl = blobUrls[srcKey] || null;
            const dstUrl = blobUrls[dstKey] || null;
            const isComparing = activeCompareKey === match.matchKey;

            return (
              <div
                key={match.matchKey}
                data-testid={`similar-photo-match-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                        match.matchScope === 'cross_account'
                          ? 'bg-rose-50 text-rose-800 border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      <AlertTriangle size={11} aria-hidden="true" />
                      {match.matchScope === 'cross_account'
                        ? t('admin:risk.similarPhotos.scopeCrossAccount')
                        : t('admin:risk.similarPhotos.scopeSameDonor')}
                    </span>
                    <span className="font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800">
                      {t('admin:risk.similarPhotos.hammingLabel', {
                        distance: match.hammingDistance,
                        pct: match.similarityPct,
                      })}
                    </span>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant={isComparing ? 'secondary' : 'outline'}
                    data-testid={`similar-compare-btn-${idx}`}
                    onClick={() => {
                      setActiveCompareKey(isComparing ? null : match.matchKey);
                      setSliderPos(50);
                    }}
                    className="min-h-[36px] text-xs"
                  >
                    <SlidersHorizontal size={13} aria-hidden="true" />
                    <span>
                      {isComparing
                        ? t('admin:risk.similarPhotos.hideSlider')
                        : t('admin:risk.similarPhotos.openSlider')}
                    </span>
                  </Button>
                </div>

                {/* Swipe / Compare Overlay Slider */}
                {isComparing && (
                  <div
                    data-testid={`similar-compare-panel-${idx}`}
                    className="rounded-xl border border-teal-200 bg-slate-50 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-700">
                      <span>{t('admin:risk.similarPhotos.flaggedSide')}</span>
                      <span>{t('admin:risk.similarPhotos.matchedSide')}</span>
                    </div>
                    <div className="relative w-full max-w-md mx-auto h-48 rounded-lg overflow-hidden border border-slate-300 bg-white select-none">
                      {dstUrl && (
                        <img
                          src={dstUrl}
                          alt={match.matchedPhoto.medicineName}
                          className="absolute inset-0 w-full h-full object-contain"
                        />
                      )}
                      {srcUrl && (
                        <div
                          className="absolute inset-0 overflow-hidden"
                          style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                        >
                          <img
                            src={srcUrl}
                            alt={match.sourcePhoto.medicineName}
                            className="w-full h-full object-contain bg-white"
                          />
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-y-0 w-0.5 bg-teal-600 pointer-events-none"
                        style={{ left: `${sliderPos}%` }}
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <label
                        htmlFor={`compare-range-${idx}`}
                        className="text-[11px] font-medium text-slate-600 shrink-0"
                      >
                        {t('admin:risk.similarPhotos.sliderAria')}
                      </label>
                      <input
                        id={`compare-range-${idx}`}
                        data-testid={`similar-compare-slider-${idx}`}
                        type="range"
                        min={0}
                        max={100}
                        value={sliderPos}
                        onChange={(e) => setSliderPos(Number(e.target.value))}
                        className="w-full accent-[#0F766E]"
                      />
                    </div>
                  </div>
                )}

                {/* Side-by-Side Comparison Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Flagged Submission Photo */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        {t('admin:risk.similarPhotos.flaggedSide')}
                      </span>
                      <span className="font-mono text-[11px] text-slate-600">
                        {match.sourcePhoto.donationCode}
                      </span>
                    </div>
                    <PhotoFrame
                      src={srcUrl}
                      alt={`${match.sourcePhoto.medicineName} (${match.sourcePhoto.donationCode})`}
                      zoomLabel={t('admin:risk.similarPhotos.zoom')}
                      emptyLabel={t('admin:risk.similarPhotos.loadingPhoto')}
                      onZoom={() =>
                        srcUrl &&
                        setLightboxState({
                          src: srcUrl,
                          title: `${match.sourcePhoto.donationCode} · ${match.sourcePhoto.medicineName}`,
                        })
                      }
                    />
                    <div className="text-xs space-y-1">
                      <p className="font-medium text-slate-900">
                        {match.sourcePhoto.medicineName}
                        {match.sourcePhoto.batchNumber ? ` · ${match.sourcePhoto.batchNumber}` : ''}
                      </p>
                      <QualityChips flags={match.sourcePhoto.qualityFlags} t={t} />
                    </div>
                  </div>

                  {/* Matched Photo (Redacted Donor Ref Only) */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-semibold text-slate-800">
                        {t('admin:risk.similarPhotos.matchedSide')}
                      </span>
                      <Link
                        to={match.matchedPhoto.adminRiskRoute}
                        data-testid={`similar-match-link-${idx}`}
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-teal-700 hover:underline"
                      >
                        <span>{match.matchedPhoto.donationCode}</span>
                        <ExternalLink size={11} aria-hidden="true" />
                      </Link>
                    </div>
                    <PhotoFrame
                      src={dstUrl}
                      alt={`${match.matchedPhoto.medicineName} (${match.matchedPhoto.donationCode})`}
                      zoomLabel={t('admin:risk.similarPhotos.zoom')}
                      emptyLabel={t('admin:risk.similarPhotos.loadingPhoto')}
                      onZoom={() =>
                        dstUrl &&
                        setLightboxState({
                          src: dstUrl,
                          title: `${match.matchedPhoto.donationCode} (${match.matchedPhoto.donorRef}) · ${match.matchedPhoto.medicineName}`,
                        })
                      }
                    />
                    <div className="text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <p className="font-medium text-slate-900">
                          {match.matchedPhoto.medicineName}
                          {match.matchedPhoto.batchNumber
                            ? ` · ${match.matchedPhoto.batchNumber}`
                            : ''}
                        </p>
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {match.matchedPhoto.donorRef}
                        </span>
                      </div>
                      <QualityChips flags={match.matchedPhoto.qualityFlags} t={t} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Lightbox
        isOpen={Boolean(lightboxState)}
        onClose={() => setLightboxState(null)}
        src={lightboxState?.src}
        title={lightboxState?.title}
      />
    </section>
  );
}
