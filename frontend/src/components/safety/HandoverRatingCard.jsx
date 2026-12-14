import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Star, Lock, Edit3, CheckCircle2, Info } from 'lucide-react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import useOnlineStatus from '../../hooks/useOnlineStatus';
import { usePublicConfig } from '../../hooks/usePublicConfig';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatDateTimeIST } from '../../utils/format';
import {
  getTransferRatingContext,
  submitRating,
  updateRating,
} from '../../api/rating.api';

const POSITIVE_TAGS = [
  'on_time',
  'polite',
  'clear_communication',
  'well_organized',
  'medicines_as_described',
];

const NEGATIVE_TAGS = [
  'late',
  'unprepared',
  'unclear_communication',
  'medicines_not_as_described',
  'no_show',
];

export default function HandoverRatingCard({
  transferId,
  transferStatus,
  hasReceivedItem = true,
  onSubmitted = null,
}) {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const enabled = config?.features?.ratings !== false;
  const isOnline = useOnlineStatus();

  const [ctx, setCtx] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  const [stars, setStars] = useState(5);
  const [tags, setTags] = useState([]);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isEligibleStatus =
    ['completed', 'partially_completed'].includes(transferStatus) && hasReceivedItem;

  const loadContext = useCallback(async () => {
    if (!enabled || !transferId || !isEligibleStatus) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getTransferRatingContext(transferId);
      const data = res?.data || null;
      setCtx(data);
      if (data?.myRating) {
        setStars(data.myRating.stars || 5);
        setTags(data.myRating.tags || []);
        setComment(data.myRating.comment || '');
      }
    } catch {
      setCtx(null);
    } finally {
      setLoading(false);
    }
  }, [enabled, transferId, isEligibleStatus]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  if (!enabled || !isEligibleStatus) return null;
  if (loading) {
    return (
      <Card className="p-5 flex justify-center">
        <Spinner size="sm" />
      </Card>
    );
  }
  if (!ctx || (!ctx.canRate && !ctx.myRating)) return null;

  const toggleTag = (tag) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (ctx.myRating) {
        await updateRating(ctx.myRating._id, {
          stars,
          tags,
          comment: comment.trim(),
        });
        toast.success(t('ratings.editSuccess'));
        setEditing(false);
      } else {
        await submitRating({
          transferId,
          stars,
          tags,
          comment: comment.trim(),
        });
        toast.success(t('ratings.submitSuccess'));
      }
      await loadContext();
      onSubmitted?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('ratings.submitError')));
    } finally {
      setSubmitting(false);
    }
  };

  const showForm = ctx.canRate || editing;

  return (
    <Card className="p-5 border border-neutral-900/10 bg-white space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#171717]">{t('ratings.cardTitle')}</h3>
          <p className="text-xs text-text-muted mt-0.5">
            {ctx.isPrivateDonorAssessment
              ? t('ratings.ngoSubtitle')
              : t('ratings.donorSubtitle', { name: ctx.counterpartyName })}
          </p>
        </div>

        {ctx.myRating && !editing && (
          <div className="flex items-center gap-2">
            {ctx.myRating.canEdit ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={!isOnline}
                onClick={() => setEditing(true)}
              >
                <Edit3 size={12} />
                <span>{t('ratings.editBtn')}</span>
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                <Lock size={11} />
                <span>{t('ratings.lockedBadge')}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {ctx.isPrivateDonorAssessment && (
        <div
          role="note"
          className="flex items-start gap-2 p-2.5 rounded-lg bg-[#F0FDFA] border border-[#0F766E]/20 text-[11px] text-[#115E59]"
        >
          <Info size={14} className="shrink-0 mt-0.5 text-[#0F766E]" />
          <span>{t('ratings.ngoPrivateAssessmentNote')}</span>
        </div>
      )}

      {showForm ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <span className="block text-xs font-medium text-[#171717] mb-1.5">
              {t('ratings.starsLabel')}
            </span>
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label={t('ratings.starsLabel')}>
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= stars;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={stars === value}
                    aria-label={t('ratings.starOptionAria', { count: value })}
                    onClick={() => setStars(value)}
                    className="p-1.5 rounded-lg hover:bg-amber-50 focus-ring"
                  >
                    <Star
                      size={22}
                      className={
                        active ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                      }
                    />
                  </button>
                );
              })}
              <span className="ml-2 text-xs font-medium text-slate-700 tabular-nums">
                {stars}/5
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#171717]">
              {t('ratings.tagsLabel')}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {POSITIVE_TAGS.map((tag) => {
                const selected = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
                      selected
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-medium'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {t(`ratings.tags.${tag}`)}
                  </button>
                );
              })}
              {NEGATIVE_TAGS.map((tag) => {
                const selected = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
                      selected
                        ? 'bg-rose-50 border-rose-400 text-rose-800 font-medium'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {t(`ratings.tags.${tag}`)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor={`rating-comment-${transferId}`}
              className="block text-xs font-medium text-[#171717] mb-1"
            >
              {t('ratings.commentLabel')}
            </label>
            <textarea
              id={`rating-comment-${transferId}`}
              rows={2}
              maxLength={300}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t('ratings.commentPlaceholder')}
              className="w-full px-3 py-2 text-xs border border-neutral-900/15 rounded-lg"
            />
            <div className="flex items-center justify-between text-[11px] text-text-muted mt-1">
              <span>{t('ratings.commentPrivacyHint')}</span>
              <span className="tabular-nums">{comment.length}/300</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            {editing && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={submitting}
                onClick={() => setEditing(false)}
              >
                {t('actions.cancel')}
              </Button>
            )}
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={submitting || !isOnline}
            >
              {submitting ? t('ratings.submittingBtn') : t('ratings.submitBtn')}
            </Button>
          </div>
        </form>
      ) : (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-700 font-medium">
            <CheckCircle2 size={14} />
            <span>{t('ratings.submittedBanner', { stars: ctx.myRating.stars })}</span>
          </div>
          {ctx.myRating.tags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {ctx.myRating.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-0.5 rounded-full text-[11px] bg-white border border-slate-200 text-slate-700"
                >
                  {t(`ratings.tags.${tag}`)}
                </span>
              ))}
            </div>
          )}
          {ctx.myRating.comment && <p className="text-slate-700">{ctx.myRating.comment}</p>}
          {ctx.myRating.canEdit && (
            <p className="text-[11px] text-text-muted">
              {t('ratings.editableUntil', {
                deadline: formatDateTimeIST(ctx.myRating.editDeadline),
              })}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
