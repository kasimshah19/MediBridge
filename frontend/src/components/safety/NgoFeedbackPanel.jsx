import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Star, MessageSquare, ShieldCheck, Info } from 'lucide-react';
import Card from '../ui/Card';
import Badge from '../ui/Badge';
import Spinner from '../ui/Spinner';
import ReportProblemButton from './ReportProblemButton';
import { getMyOrganizationFeedback } from '../../api/rating.api';
import { usePublicConfig } from '../../hooks/usePublicConfig';
import { formatDateIST } from '../../utils/format';

export default function NgoFeedbackPanel() {
  const { t } = useTranslation(['ngo', 'common']);
  const { config } = usePublicConfig();
  const enabled = config?.features?.ratings !== false;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);
    try {
      const res = await getMyOrganizationFeedback();
      setData(res?.data || null);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    load();
  }, [load]);

  if (!enabled) return null;

  if (loading) {
    return (
      <Card className="p-8 flex justify-center">
        <Spinner size="md" />
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-6 text-sm text-[#525252]">
        {t('ngo:feedback.loadError')}
      </Card>
    );
  }

  const summary = data.ratingSummary || {};
  const minPublic = Number(data.minPublic || 3);
  const count = Number(summary.count || 0);
  const meetsMinimum = Boolean(summary.meetsMinimum && summary.avg != null);
  const tagEntries = Object.entries(data.tagCounts || {}).sort((a, b) => b[1] - a[1]);
  const comments = data.comments || [];

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-500 fill-amber-500" aria-hidden="true" />
              <h2 className="text-base font-medium text-[#171717]">
                {t('ngo:feedback.title')}
              </h2>
            </div>
            <p className="text-xs text-[#525252] mt-1">
              {t('ngo:feedback.privacyNote')}
            </p>
          </div>

          {meetsMinimum ? (
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-lg bg-amber-50 border border-amber-200 shrink-0">
              <div className="flex items-center gap-1">
                <Star className="w-5 h-5 fill-amber-500 text-amber-500" aria-hidden="true" />
                <span className="text-2xl font-semibold text-amber-900 tabular-nums">
                  {Number(summary.avg).toFixed(1)}
                </span>
                <span className="text-xs text-amber-800">/ 5</span>
              </div>
              <div className="h-6 w-px bg-amber-200" />
              <span className="text-xs font-medium text-amber-900 tabular-nums">
                {t('common:ratings.ratingCount', { count })}
              </span>
            </div>
          ) : (
            <Badge color="neutral">
              {t('common:ratings.notEnoughRatings')}
            </Badge>
          )}
        </div>

        {!meetsMinimum && (
          <div className="mt-4 rounded-lg border border-neutral-900/10 bg-[#FAFAFA] p-4 flex items-start gap-3">
            <Info className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-[#404040] space-y-1">
              <p className="font-medium text-[#171717]">
                {t('ngo:feedback.belowThresholdTitle', { count, min: minPublic })}
              </p>
              <p>{t('ngo:feedback.thresholdExplanation', { min: minPublic })}</p>
            </div>
          </div>
        )}
      </Card>

      {meetsMinimum && tagEntries.length > 0 && (
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-medium text-[#171717]">
            {t('ngo:feedback.tagSummaryTitle')}
          </h3>
          <div className="flex flex-wrap gap-2">
            {tagEntries.map(([tag, tagCount]) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/20"
              >
                <span>{t(`common:ratings.tags.${tag}`, { defaultValue: tag })}</span>
                <span className="font-semibold tabular-nums">×{tagCount}</span>
              </span>
            ))}
          </div>
        </Card>
      )}

      {meetsMinimum && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
              <h3 className="text-sm font-medium text-[#171717]">
                {t('ngo:feedback.commentsTitle')}
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-[#525252]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
              {t('ngo:feedback.anonymousLabel')}
            </span>
          </div>

          {comments.length === 0 ? (
            <p className="text-xs text-[#525252]">{t('ngo:feedback.noCommentsYet')}</p>
          ) : (
            <div className="divide-y divide-neutral-900/10">
              {comments.map((item) => (
                <div key={item._id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                        <span className="tabular-nums">{item.stars}/5</span>
                      </span>
                      <span className="text-xs text-[#525252]">
                        {formatDateIST(item.createdAt)}
                      </span>
                    </div>
                    <ReportProblemButton
                      targetType="rating"
                      targetId={item._id}
                      defaultCategory="misleading_information"
                      size="xs"
                      variant="ghost"
                    />
                  </div>
                  {item.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded text-[11px] bg-[#F4F4F5] text-[#404040]"
                        >
                          {t(`common:ratings.tags.${tag}`, { defaultValue: tag })}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-sm text-[#262626] whitespace-pre-wrap break-words">
                    {item.comment}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
