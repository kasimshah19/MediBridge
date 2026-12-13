import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, RefreshCw, Search, MapPin } from 'lucide-react';
import PageHeader from '../../components/layout/PageHeader';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import RequestError from '../../components/ui/RequestError';
import ForecastNotice from '../../components/forecast/ForecastNotice';
import DataHealthCard from '../../components/forecast/DataHealthCard';
import ReliabilityBadge from '../../components/forecast/ReliabilityBadge';
import TrendChip from '../../components/forecast/TrendChip';
import ForecastChart from '../../components/forecast/ForecastChart';
import BacktestPanel from '../../components/forecast/BacktestPanel';
import EmptyInsufficientData from '../../components/forecast/EmptyInsufficientData';
import { getPublicConfig } from '../../api/public.api';
import {
  getAdminForecastSummary,
  getAdminForecastMedicines,
  getAdminForecastMedicineDetail,
  getAdminForecastGeo,
  downloadAdminForecastCsv,
} from '../../api/forecast.api';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';

const GAP_BADGE = {
  'likely shortage': 'bg-rose-50 text-rose-800 border-rose-200',
  'likely surplus': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  balanced: 'bg-teal-50 text-teal-800 border-teal-200',
  'insufficient data': 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function AdminForecastPage() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:forecast.pageTitle'), noIndex: true });
  const [granularity, setGranularity] = useState('month');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [publicForecastCfg, setPublicForecastCfg] = useState(null);
  const [summary, setSummary] = useState(null);
  const [medicinesData, setMedicinesData] = useState(null);
  const [geoData, setGeoData] = useState(null);
  const [selectedKey, setSelectedKey] = useState(null);
  const [detail, setDetail] = useState(null);

  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cfgRes, sumRes, medRes, geoRes] = await Promise.all([
        getPublicConfig().catch(() => null),
        getAdminForecastSummary(),
        getAdminForecastMedicines({ granularity, limit: 30, search: debouncedSearch }),
        getAdminForecastGeo(),
      ]);
      setPublicForecastCfg(cfgRes?.data?.forecast || null);
      setSummary(sumRes?.data || null);
      setMedicinesData(medRes?.data || null);
      setGeoData(geoRes?.data || null);

      const list = medRes?.data?.medicines || [];
      if (list.length > 0 && !selectedKey) {
        const firstReady = list.find((m) => m.status === 'ready') || list[0];
        setSelectedKey(firstReady.nameKey);
      } else if (list.length === 0) {
        setSelectedKey(null);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, t('admin:forecast.loadError')));
    } finally {
      setLoading(false);
    }
  }, [granularity, debouncedSearch, selectedKey, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    let active = true;
    if (!selectedKey) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    getAdminForecastMedicineDetail(selectedKey, { granularity })
      .then((res) => {
        if (active) setDetail(res?.data || null);
      })
      .catch(() => {
        if (active) setDetail(null);
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedKey, granularity]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const blob = await downloadAdminForecastCsv({ granularity });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `medibridge-demand-forecast-${granularity}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const medicines = medicinesData?.medicines || [];
  const hasReady = medicines.some((m) => m.status === 'ready');

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin:forecast.title')}
        subtitle={t('admin:forecast.subtitle')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setGranularity('month')}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-medium ${
                  granularity === 'month' ? 'bg-teal-700 text-white' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t('admin:forecast.monthly')}
              </button>
              <button
                type="button"
                onClick={() => setGranularity('week')}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-medium ${
                  granularity === 'week' ? 'bg-teal-700 text-white' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t('admin:forecast.weekly')}
              </button>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              isLoading={exporting}
              className="min-h-[44px]"
            >
              <Download size={14} />
              {t('admin:forecast.exportCsv')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadData}
              className="min-h-[44px]"
            >
              <RefreshCw size={14} />
              {t('admin:forecast.refresh')}
            </Button>
          </div>
        }
      />

      {i18n.language !== 'en' && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
          {t('common:banners.receiptEnglishNote')}
        </p>
      )}

      <ForecastNotice />

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <RequestError title={t('admin:forecast.errorTitle')} message={error} onRetry={loadData} />
      ) : (
        <>
          <DataHealthCard
            dataHealth={medicinesData?.dataHealth || summary?.dataHealth}
            granularity={granularity}
            publicForecastConfig={publicForecastCfg}
          />

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title={t('admin:forecast.kpis.req6mTitle')}
              value={summary?.totalsLast6Months?.requirementsCreated ?? 0}
              description={t('admin:forecast.kpis.req6mDesc')}
            />
            <StatCard
              title={t('admin:forecast.kpis.units6mTitle')}
              value={summary?.totalsLast6Months?.unitsRequested ?? 0}
              description={t('admin:forecast.kpis.units6mDesc')}
            />
            <StatCard
              title={t('admin:forecast.kpis.supply6mTitle')}
              value={summary?.totalsLast6Months?.unitsApproved ?? 0}
              description={t('admin:forecast.kpis.supply6mDesc')}
            />
            <StatCard
              title={t('admin:forecast.kpis.sufficientTitle')}
              value={summary?.medicinesWithSufficientData ?? 0}
              description={t('admin:forecast.kpis.sufficientDesc', { count: summary?.totalsLast6Months?.activeOrganizations ?? 0 })}
            />
          </div>

          {/* Rising & Falling Trends */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">{t('admin:forecast.movers.topRising')}</h3>
              {summary?.topRising?.length > 0 ? (
                <ul className="space-y-2">
                  {summary.topRising.map((item) => (
                    <li
                      key={item.nameKey}
                      className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5"
                    >
                      <span className="font-medium text-slate-900">{item.displayName}</span>
                      <TrendChip direction="rising" percentChange={item.percentChangePerPeriod} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  {t('admin:forecast.movers.noRising')}
                </p>
              )}
            </Card>

            <Card className="p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">{t('admin:forecast.movers.topFalling')}</h3>
              {summary?.topFalling?.length > 0 ? (
                <ul className="space-y-2">
                  {summary.topFalling.map((item) => (
                    <li
                      key={item.nameKey}
                      className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5"
                    >
                      <span className="font-medium text-slate-900">{item.displayName}</span>
                      <TrendChip direction="falling" percentChange={item.percentChangePerPeriod} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  {t('admin:forecast.movers.noFalling')}
                </p>
              )}
            </Card>
          </div>

          {!hasReady && medicines.length === 0 ? (
            <EmptyInsufficientData progress={medicinesData?.progress || summary?.progress} />
          ) : (
            <>
              {/* Filter + Table */}
              <Card className="p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">{t('admin:forecast.table.title')}</h3>
                  <div className="relative w-full sm:w-72">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t('admin:forecast.table.searchPlaceholder')}
                      aria-label={t('admin:forecast.table.searchAria')}
                      className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {!hasReady && (
                  <EmptyInsufficientData
                    progress={medicinesData?.progress || summary?.progress}
                    description={t('admin:forecast.table.partialNote')}
                  />
                )}

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.table.medicine')}</th>
                        <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.table.reliability')}</th>
                        <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.table.trend')}</th>
                        <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.table.nextEstimate')}</th>
                        <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.table.gapOutlook')}</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">{t('admin:forecast.table.chart')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {medicines.map((med) => (
                        <tr key={med.nameKey} className="hover:bg-slate-50/60">
                          <td className="px-3.5 py-2.5 font-medium text-slate-900">
                            {med.displayName}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <ReliabilityBadge
                              reliability={med.reliability}
                              intermittent={med.intermittent}
                            />
                          </td>
                          <td className="px-3.5 py-2.5">
                            {med.status === 'ready' ? (
                              <TrendChip
                                direction={med.trendDirection}
                                percentChange={med.trend?.percentChangePerPeriod}
                              />
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono">
                            {med.status === 'ready' && med.nextPeriod
                              ? t('admin:forecast.table.unitsEstimate', { count: med.nextPeriod.estimate })
                              : t('admin:forecast.table.insufficientData')}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-medium capitalize ${
                                GAP_BADGE[med.gapStatus] || GAP_BADGE['insufficient data']
                              }`}
                            >
                              {t(`admin:forecast.gapStatus.${med.gapStatus}`, { defaultValue: med.gapStatus })}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant={selectedKey === med.nameKey ? 'secondary' : 'outline'}
                              onClick={() => setSelectedKey(med.nameKey)}
                              className="min-h-[40px]"
                            >
                              {t('admin:forecast.table.inspect')}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Selected Medicine Demand vs Supply Chart */}
              {selectedKey && (
                <Card className="p-5 space-y-4">
                  {loadingDetail ? (
                    <Skeleton className="h-72 w-full rounded-xl" />
                  ) : detail ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">
                            {t('admin:forecast.detail.title', { name: detail.displayName })}
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">{detail.explanation}</p>
                        </div>
                        <ReliabilityBadge
                          reliability={detail.reliability}
                          intermittent={detail.intermittent}
                        />
                      </div>

                      <ForecastChart
                        history={detail.history}
                        nextPeriod={detail.nextPeriod}
                        status={detail.status}
                        showSupply
                        showFulfilment
                      />

                      {detail.status === 'ready' && (
                        <BacktestPanel
                          backtest={detail.backtest}
                          method={detail.nextPeriod?.method}
                        />
                      )}

                      {detail.organizationContributions?.length > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-800">
                              {t('admin:forecast.detail.orgShareTitle')}
                            </span>
                            {detail.organizationNamesHidden && (
                              <span className="text-slate-500">
                                {t('admin:forecast.detail.namesOmitted')}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {detail.organizationContributions.map((c, idx) => (
                              <span
                                key={idx}
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700"
                              >
                                {c.label}: <strong>{t('admin:forecast.detail.sharePercent', { pct: c.percentage })}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  ) : null}
                </Card>
              )}
            </>
          )}

          {/* Privacy-Safe City Demand Table */}
          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin size={16} className="text-teal-700" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900">
                  {t('admin:forecast.cityTable.title')}
                </h3>
              </div>
              {geoData?.minContributors && (
                <span className="text-xs text-slate-500">
                  {t('admin:forecast.cityTable.minContributors', { count: geoData.minContributors })}
                </span>
              )}
            </div>

            {geoData?.notice && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                {geoData.notice}
              </p>
            )}

            {geoData?.cities?.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.cityTable.colCity')}</th>
                      <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.cityTable.colState')}</th>
                      <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.cityTable.colContributors')}</th>
                      <th className="px-3.5 py-2.5 font-medium">{t('admin:forecast.cityTable.colUnitsRequested')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {geoData.cities.map((c) => (
                      <tr key={`${c.city}-${c.state}`}>
                        <td className="px-3.5 py-2.5 font-medium text-slate-900">{c.city}</td>
                        <td className="px-3.5 py-2.5 text-slate-700">{c.state}</td>
                        <td className="px-3.5 py-2.5 text-slate-700">{c.contributors}</td>
                        <td className="px-3.5 py-2.5 font-mono text-slate-900">{c.totalRequested}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyInsufficientData
                title={t('admin:forecast.cityTable.emptyTitle')}
                description={t('admin:forecast.cityTable.emptyDescription', { count: geoData?.minContributors ?? 3 })}
              />
            )}
          </Card>
        </>
      )}
    </div>
  );
}
