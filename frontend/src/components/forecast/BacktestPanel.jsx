import { useTranslation } from 'react-i18next';
import { CheckCircle2, AlertCircle } from 'lucide-react';

/**
 * Displays rolling one-step-ahead backtest metrics vs naive baseline.
 */
export default function BacktestPanel({ backtest, method = null }) {
  const { t } = useTranslation('common');

  if (!backtest || backtest.count === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        {t('forecast.backtest.notEnough')}
      </div>
    );
  }

  const errorValue = backtest.mape ?? backtest.smape;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{t('forecast.backtest.title')}</h3>
          <p className="text-xs text-slate-600">
            {t('forecast.backtest.testedAcross', { count: backtest.count })}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
            backtest.beatsNaive
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {backtest.beatsNaive ? (
            <>
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>{t('forecast.backtest.beatsNaive')}</span>
            </>
          ) : (
            <>
              <AlertCircle size={13} aria-hidden="true" />
              <span>{t('forecast.backtest.wmaFallback')}</span>
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
          <span className="text-slate-500 block">{t('forecast.backtest.mapeLabel')}</span>
          <strong className="text-slate-900 text-sm">
            {errorValue !== null
              ? t('forecast.backtest.aboutPct', { pct: Math.round(errorValue) })
              : t('forecast.backtest.na')}
          </strong>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
          <span className="text-slate-500 block">{t('forecast.backtest.smapeLabel')}</span>
          <strong className="text-slate-900 text-sm">
            {backtest.smape !== null ? `${Math.round(backtest.smape)}%` : t('forecast.backtest.na')}
          </strong>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
          <span className="text-slate-500 block">{t('forecast.backtest.maeLabel')}</span>
          <strong className="text-slate-900 text-sm">
            {backtest.mae !== null
              ? t('forecast.backtest.maeUnits', { mae: backtest.mae })
              : t('forecast.backtest.na')}
          </strong>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
          <span className="text-slate-500 block">{t('forecast.backtest.methodLabel')}</span>
          <strong className="text-slate-900 font-mono text-xs">{method || 'wma'}</strong>
        </div>
      </div>
    </div>
  );
}
