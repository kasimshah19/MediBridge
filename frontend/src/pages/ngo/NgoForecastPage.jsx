import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { useNavigate } from 'react-router-dom';
import { BarChart3, PlusCircle, RefreshCw } from 'lucide-react';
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
  getNgoForecastSummary,
  getNgoForecastMedicines,
  getNgoForecastMedicineDetail,
} from '../../api/forecast.api';

export default function NgoForecastPage() {
  const { t } = useTranslation('ngo');
  const navigate = useNavigate();

  usePageMeta({ title: t('forecast.pageTitle') });

  const [granularity, setGranularity] = useState('month');
  const [publicForecastCfg, setPublicForecastCfg] = useState(null);
  const [summary, setSummary] = useState(null);
  const [medicinesData, setMedicinesData] = useState(null);
  const [selectedKey, setSelectedKey] = useState(null);
  const [detail, setDetail] = useState(null);

  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState('');

  const loadForecast = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cfgRes, sumRes, medRes] = await Promise.all([
        getPublicConfig().catch(() => null),
        getNgoForecastSummary(),
        getNgoForecastMedicines({ granularity, limit: 25 }),
      ]);
      setPublicForecastCfg(cfgRes?.data?.forecast || null);
      setSummary(sumRes?.data || null);
      setMedicinesData(medRes?.data || null);

      const list = medRes?.data?.medicines || [];
      const firstReady = list.find((m) => m.status === 'ready') || list[0] || null;
      setSelectedKey(firstReady ? firstReady.nameKey : null);
    } catch (err) {
      setError(getApiErrorMessage(err, t('forecast.loadError')));
    } finally {
      setLoading(false);
    }
  }, [granularity]);

  useEffect(() => {
    loadForecast();
  }, [loadForecast]);

  useEffect(() => {
    let active = true;
    if (!selectedKey) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    getNgoForecastMedicineDetail(selectedKey, { granularity })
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

  const medicines = medicinesData?.medicines || [];
  const hasReadyMedicine = medicines.some((m) => m.status === 'ready');
  const firstHistoryMed = medicines.find((m) => (m.history || []).length > 0) || null;

  const handlePrefillRequirement = (med) => {
    const qty = med?.nextPeriod?.estimate || 10;
    const medName = med?.displayName || med?.nameKey || '';
    navigate(
      `/ngo/requirements?medicine=${encodeURIComponent(medName)}&qty=${encodeURIComponent(qty)}`
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('forecast.title')}
        subtitle={t('forecast.subtitle')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setGranularity('month')}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-medium transition-colors ${
                  granularity === 'month'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t('forecast.monthly')}
              </button>
              <button
                type="button"
                onClick={() => setGranularity('week')}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-medium transition-colors ${
                  granularity === 'week'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t('forecast.weekly')}
              </button>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadForecast}
              className="min-h-[44px]"
            >
              <RefreshCw size={14} />
              {t('forecast.refresh')}
            </Button>
          </div>
        }
      />

      <ForecastNotice />

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <RequestError title={t('forecast.errTitle')} message={error} onRetry={loadForecast} />
      ) : (
        <>
          <DataHealthCard
            dataHealth={medicinesData?.dataHealth || summary?.dataHealth}
            granularity={granularity}
            publicForecastConfig={publicForecastCfg}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              title={t('forecast.statReqTitle')}
              value={summary?.totalsLast6Months?.requirementsCreated ?? 0}
              description={t('forecast.statReqDesc')}
            />
            <StatCard
              title={t('forecast.statUnitsReqTitle')}
              value={summary?.totalsLast6Months?.unitsRequested ?? 0}
              description={t('forecast.statUnitsReqDesc')}
            />
            <StatCard
              title={t('forecast.statUnitsRecTitle')}
              value={summary?.totalsLast6Months?.unitsReceived ?? 0}
              description={t('forecast.statUnitsRecDesc')}
            />
          </div>

          {!hasReadyMedicine ? (
            <div className="space-y-4">
              <EmptyInsufficientData progress={medicinesData?.progress || summary?.progress} />
              {firstHistoryMed && (
                <Card className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {t('forecast.recordedHistory', { name: firstHistoryMed.displayName })}
                    </h3>
                    <ReliabilityBadge reliability="insufficient" />
                  </div>
                  <p className="text-xs text-slate-600">{firstHistoryMed.explanation}</p>
                  <ForecastChart
                    history={firstHistoryMed.history}
                    status="insufficient_data"
                  />
                </Card>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Top Requested Medicines Table */}
              <div className="lg:col-span-5 space-y-3">
                <Card className="overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
                    <BarChart3 size={16} className="text-teal-700" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-900">{t('forecast.orgMedicinesTitle')}</h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {medicines.map((med) => {
                      const active = selectedKey === med.nameKey;
                      return (
                        <button
                          key={med.nameKey}
                          type="button"
                          onClick={() => setSelectedKey(med.nameKey)}
                          className={`w-full text-left px-4 py-3.5 transition-colors space-y-1.5 ${
                            active ? 'bg-teal-50/70' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-sm text-slate-900 truncate">
                              {med.displayName}
                            </span>
                            {med.status === 'ready' && med.nextPeriod ? (
                              <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-full">
                                {t('forecast.estUnitsBadge', { estimate: med.nextPeriod.estimate })}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-500">{t('forecast.collectingData')}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <ReliabilityBadge
                              reliability={med.reliability}
                              intermittent={med.intermittent}
                            />
                            {med.status === 'ready' && (
                              <TrendChip
                                direction={med.trendDirection}
                                percentChange={med.trend?.percentChangePerPeriod}
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Card>
              </div>

              {/* Medicine Detail Drawer/Panel */}
              <div className="lg:col-span-7">
                {loadingDetail ? (
                  <Skeleton className="h-96 w-full rounded-2xl" />
                ) : detail ? (
                  <Card className="p-5 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <h3 className="text-base sm:text-lg font-semibold text-slate-900">
                          {detail.displayName}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 mt-1">
                          {detail.explanation}
                        </p>
                      </div>
                      {detail.status === 'ready' && detail.nextPeriod && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handlePrefillRequirement(detail)}
                          className="min-h-[44px]"
                        >
                          <PlusCircle size={15} />
                          {t('forecast.createReqBtn')}
                        </Button>
                      )}
                    </div>

                    {detail.status !== 'ready' ? (
                      <>
                        <EmptyInsufficientData progress={detail.progress} />
                        <ForecastChart history={detail.history} status="insufficient_data" />
                      </>
                    ) : (
                      <>
                        <ForecastChart
                          history={detail.history}
                          nextPeriod={detail.nextPeriod}
                          status={detail.status}
                        />

                        {detail.nextPeriod?.notice && (
                          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                            {detail.nextPeriod.notice}
                          </p>
                        )}

                        <BacktestPanel
                          backtest={detail.backtest}
                          method={detail.nextPeriod?.method}
                        />

                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                          {detail.seasonal?.status === 'ready'
                            ? t('forecast.seasonalReady')
                            : t('forecast.seasonalInsufficient')}
                        </div>
                      </>
                    )}
                  </Card>
                ) : (
                  <EmptyInsufficientData progress={medicinesData?.progress} />
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
