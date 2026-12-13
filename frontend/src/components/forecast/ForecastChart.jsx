import { useTranslation } from 'react-i18next';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

/**
 * Recharts ComposedChart displaying real historical bars, moving average, trend line,
 * and ONLY when status === 'ready', an explicitly labeled "Estimate" projected bar.
 */
export default function ForecastChart({
  history = [],
  nextPeriod = null,
  status = 'insufficient_data',
  showSupply = false,
  showFulfilment = false,
}) {
  const { t } = useTranslation('common');

  if (!history || history.length === 0) {
    return null;
  }

  const chartData = history.map((item) => ({
    bucket: item.bucket,
    actualDemand: item.quantity,
    movingAverage: Number(Number(item.movingAverage || 0).toFixed(1)),
    trendValue: Number(Number(item.trendValue || 0).toFixed(1)),
    supplyQuantity: item.supplyQuantity ?? null,
    fulfilmentQuantity: item.fulfilmentQuantity ?? null,
    estimatedDemand: null,
  }));

  const showProjection = status === 'ready' && nextPeriod && Number.isFinite(nextPeriod.estimate);
  if (showProjection) {
    chartData.push({
      bucket: t('forecast.chart.nextEstimateBucket'),
      actualDemand: null,
      movingAverage: null,
      trendValue: null,
      supplyQuantity: null,
      fulfilmentQuantity: null,
      estimatedDemand: nextPeriod.estimate,
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-600">{t('forecast.chart.caption')}</span>
        {showProjection && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-amber-300 bg-amber-50 text-amber-900 font-semibold">
            {t('forecast.chart.estimateBadge', { estimate: nextPeriod.estimate })}
            {Number.isFinite(nextPeriod.low) && Number.isFinite(nextPeriod.high)
              ? t('forecast.chart.rangeSuffix', { low: nextPeriod.low, high: nextPeriod.high })
              : nextPeriod.wideUncertainty
              ? t('forecast.chart.wideUncertaintySuffix')
              : ''}
          </span>
        )}
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#475569' }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar
              dataKey="actualDemand"
              name={t('forecast.chart.actualDemand')}
              fill="#0F766E"
              radius={[4, 4, 0, 0]}
            />
            {showSupply && (
              <Bar
                dataKey="supplyQuantity"
                name={t('forecast.chart.approvedSupply')}
                fill="#0284C7"
                radius={[4, 4, 0, 0]}
              />
            )}
            {showFulfilment && (
              <Bar
                dataKey="fulfilmentQuantity"
                name={t('forecast.chart.receivedUnits')}
                fill="#16A34A"
                radius={[4, 4, 0, 0]}
              />
            )}
            {showProjection && (
              <Bar
                dataKey="estimatedDemand"
                name={t('forecast.chart.estimateProjected')}
                fill="#FDE68A"
                stroke="#B45309"
                strokeWidth={2}
                strokeDasharray="4 2"
                radius={[4, 4, 0, 0]}
              />
            )}
            <Line
              type="monotone"
              dataKey="movingAverage"
              name={t('forecast.chart.movingAverage')}
              stroke="#0F172A"
              strokeWidth={2}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="trendValue"
              name={t('forecast.chart.linearTrend')}
              stroke="#64748B"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
