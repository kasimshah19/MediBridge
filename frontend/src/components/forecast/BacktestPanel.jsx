import { CheckCircle2, AlertCircle } from 'lucide-react';

/**
 * Displays rolling one-step-ahead backtest metrics vs naive baseline.
 */
export default function BacktestPanel({ backtest, method = null }) {
  if (!backtest || backtest.count === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        Not enough historical points to run a rolling accuracy check yet.
      </div>
    );
  }

  const errorValue = backtest.mape ?? backtest.smape;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Historical accuracy check (backtest)</h3>
          <p className="text-xs text-slate-600">
            Tested across {backtest.count} prior periods using one-step-ahead rolling estimates.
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
              <span>Matches or beats last-period baseline</span>
            </>
          ) : (
            <>
              <AlertCircle size={13} aria-hidden="true" />
              <span>Showing moving average fallback</span>
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
          <span className="text-slate-500 block">Backtest error (MAPE)</span>
          <strong className="text-slate-900 text-sm">
            {errorValue !== null ? `about ${Math.round(errorValue)}%` : 'N/A'}
          </strong>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
          <span className="text-slate-500 block">Symmetric error (sMAPE)</span>
          <strong className="text-slate-900 text-sm">
            {backtest.smape !== null ? `${Math.round(backtest.smape)}%` : 'N/A'}
          </strong>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
          <span className="text-slate-500 block">Mean error (MAE)</span>
          <strong className="text-slate-900 text-sm">
            {backtest.mae !== null ? `${backtest.mae} units` : 'N/A'}
          </strong>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
          <span className="text-slate-500 block">Method</span>
          <strong className="text-slate-900 font-mono text-xs">{method || 'wma'}</strong>
        </div>
      </div>
    </div>
  );
}
