import { useTranslation } from 'react-i18next';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

export default function StorageGrowthChart({ history = [], quotaMb = 512 }) {
  const { t } = useTranslation(['admin']);

  const chartData = (history || []).map((point) => ({
    date: String(point.date || '').slice(5),
    usedMb: Number.isFinite(point.usedMb)
      ? point.usedMb
      : Math.round(((Number(point.totalBytes) || 0) / (1024 * 1024)) * 100) / 100,
    gridfsMb: Math.round(((Number(point.gridfsBytes) || 0) / (1024 * 1024)) * 100) / 100,
  }));

  return (
    <div className="h-44 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E5E5" />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#525252' }} />
          <YAxis
            domain={[0, (dataMax) => Math.max(Math.ceil(dataMax * 1.25), Math.min(quotaMb, 10))]}
            tick={{ fontSize: 11, fill: '#525252' }}
            unit=" MB"
          />
          <Tooltip
            formatter={(val) => [`${val} MB`, t('admin:dashboard.storage.chartSeriesUsed')]}
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E5E5E5',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Area
            type="monotone"
            dataKey="usedMb"
            stroke="#0F766E"
            fill="#CCFBF1"
            strokeWidth={2}
            name={t('admin:dashboard.storage.chartSeriesUsed')}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
