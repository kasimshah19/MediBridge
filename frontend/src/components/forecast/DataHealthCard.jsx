import { useTranslation } from 'react-i18next';
import { BarChart3, CheckCircle2, Clock } from 'lucide-react';
import Card from '../ui/Card';

/**
 * Displays real data-collection progress toward minimum statistical thresholds.
 * Reads minMonths & minWeeks from API or /api/public/config (never hardcoded).
 */
export default function DataHealthCard({
  dataHealth,
  granularity = 'month',
  publicForecastConfig = null,
}) {
  const { t } = useTranslation('common');
  const minMonths = dataHealth?.minMonths ?? publicForecastConfig?.minMonths ?? 6;
  const minWeeks = dataHealth?.minWeeks ?? publicForecastConfig?.minWeeks ?? 8;
  const seasonalMinMonths = dataHealth?.seasonalMinMonths ?? 24;

  const isWeekly = granularity === 'week';
  const have = isWeekly ? dataHealth?.weeksWithData ?? 0 : dataHealth?.monthsWithData ?? 0;
  const need = isWeekly ? minWeeks : minMonths;
  const unitLabel = t(`forecast.${isWeekly ? 'weeks' : 'months'}`);
  const pct = need > 0 ? Math.min(100, Math.round((have / need) * 100)) : 0;
  const sufficient = have >= need;

  return (
    <Card className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 size={18} className="text-teal-700 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t('forecast.dataHealth.title')}</h2>
            <p className="text-xs text-slate-600">
              {t('forecast.dataHealth.collected', { have, need, unit: unitLabel })}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
            sufficient
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {sufficient ? (
            <>
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>{t('forecast.dataHealth.metBadge')}</span>
            </>
          ) : (
            <>
              <Clock size={13} aria-hidden="true" />
              <span>{t('forecast.dataHealth.collectingBadge')}</span>
            </>
          )}
        </span>
      </div>

      <div
        role="progressbar"
        aria-valuenow={have}
        aria-valuemin={0}
        aria-valuemax={need}
        aria-label={t('forecast.dataHealth.progressAria', { have, need, unit: unitLabel })}
        className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden"
      >
        <div
          className={`h-full rounded-full transition-all ${sufficient ? 'bg-teal-700' : 'bg-amber-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
          <p className="font-semibold text-slate-900">
            {t('forecast.dataHealth.tier1Title', { minMonths, minWeeks })}
          </p>
          <p className="text-slate-600 mt-0.5">{t('forecast.dataHealth.tier1Desc')}</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
          <p className="font-semibold text-slate-900">{t('forecast.dataHealth.tier2Title')}</p>
          <p className="text-slate-600 mt-0.5">{t('forecast.dataHealth.tier2Desc')}</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
          <p className="font-semibold text-slate-900">
            {t('forecast.dataHealth.tier3Title', { seasonalMinMonths })}
          </p>
          <p className="text-slate-600 mt-0.5">{t('forecast.dataHealth.tier3Desc')}</p>
        </div>
      </div>
    </Card>
  );
}
