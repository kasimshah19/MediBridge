import { DateTime } from 'luxon';
import Request from '../models/Request.js';
import Medicine from '../models/Medicine.js';
import Transfer from '../models/Transfer.js';
import Organization from '../models/Organization.js';
import AuditLog from '../models/AuditLog.js';
import env from '../config/env.js';
import {
  MEDICINE_STATUS,
  TRANSFER_ITEM_STATUS,
  AUDIT_ACTIONS,
} from '../config/constants.js';
import { normalizeMedicineName } from '../utils/geo.js';
import { resolveName, similarity } from '../utils/medicineNames.js';
import { getMergedAliasMap, getRelatedGenericTerms } from './nameAlias.service.js';
import { TIMEZONE } from '../utils/dates.js';
import { sanitizeCsvCell } from './report.service.js';

function resolveForecastGroup(rawName, displayName, aliasMap) {
  const baseKey = normalizeMedicineName(rawName || displayName) || String(rawName || '').toLowerCase().trim();
  if (!baseKey || !env.FEATURE_NAME_NORMALIZATION || !aliasMap) {
    return { key: baseKey, displayName: displayName || baseKey };
  }
  const resolved = resolveName(rawName || displayName, aliasMap);
  if (
    resolved &&
    (resolved.matchedBy === 'brand_map' || resolved.matchedBy === 'alias') &&
    resolved.genericKey
  ) {
    const label = resolved.genericKey.charAt(0).toUpperCase() + resolved.genericKey.slice(1);
    return { key: resolved.genericKey, displayName: label };
  }
  return { key: baseKey, displayName: displayName || baseKey };
}

// ---------------------------------------------------------------------------
// IN-MEMORY TTL CACHE (role-scoped per endpoint + params)
// ---------------------------------------------------------------------------

const forecastCache = new Map();

export const clearForecastCache = () => {
  forecastCache.clear();
};

export const getForecastCached = async (key, fetcher, ttlSeconds = env.FORECAST_CACHE_SECONDS) => {
  const ttlMs = Math.max(0, Number(ttlSeconds ?? 300)) * 1000;
  if (ttlMs > 0) {
    const hit = forecastCache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data;
    }
  }
  const data = await fetcher();
  if (ttlMs > 0) {
    forecastCache.set(key, { data, expiresAt: Date.now() + ttlMs });
  }
  return data;
};

export const getForecastConfig = (overrides = {}) => ({
  enabled: env.FORECAST_ENABLED,
  minMonths: env.FORECAST_MIN_MONTHS,
  minNonZeroMonths: env.FORECAST_MIN_NONZERO_MONTHS,
  minWeeks: env.FORECAST_MIN_WEEKS,
  minNonZeroWeeks: env.FORECAST_MIN_NONZERO_WEEKS,
  seasonalMinMonths: env.FORECAST_SEASONAL_MIN_MONTHS,
  maxMedicines: env.FORECAST_MAX_MEDICINES,
  cacheSeconds: env.FORECAST_CACHE_SECONDS,
  minCityContributors: env.FORECAST_MIN_CITY_CONTRIBUTORS,
  ...overrides,
});

// ---------------------------------------------------------------------------
// PURE STATISTICAL FORECAST FUNCTIONS (no DB, no ML libraries, no fake data)
// ---------------------------------------------------------------------------

const sanitizeSeries = (series) => {
  if (!Array.isArray(series)) return [];
  return series.map((v) => {
    const n = typeof v === 'object' && v !== null ? Number(v.quantity ?? v.value ?? v.demand ?? 0) : Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
};

/**
 * Trailing simple moving average series. Handles empty/single/constant safely.
 */
export const movingAverage = (series, window = 3) => {
  const vals = sanitizeSeries(series);
  if (vals.length === 0) return [];
  const w = Math.max(1, Math.floor(Number(window) || 3));

  const out = [];
  let runningSum = 0;
  for (let i = 0; i < vals.length; i += 1) {
    runningSum += vals[i];
    if (i >= w) {
      runningSum -= vals[i - w];
    }
    const count = Math.min(i + 1, w);
    out.push(Number((runningSum / count).toFixed(4)));
  }
  return out;
};

/**
 * Trailing weighted moving average series with linearly increasing weights (1, 2, ..., k).
 */
export const weightedMovingAverage = (series, window = 3) => {
  const vals = sanitizeSeries(series);
  if (vals.length === 0) return [];
  const w = Math.max(1, Math.floor(Number(window) || 3));

  const out = [];
  for (let i = 0; i < vals.length; i += 1) {
    const start = Math.max(0, i - w + 1);
    let weightedSum = 0;
    let weightTotal = 0;
    let rank = 1;
    for (let j = start; j <= i; j += 1) {
      weightedSum += vals[j] * rank;
      weightTotal += rank;
      rank += 1;
    }
    out.push(weightTotal > 0 ? Number((weightedSum / weightTotal).toFixed(4)) : 0);
  }
  return out;
};

/**
 * Ordinary least-squares linear trend: y = intercept + slope * t, plus R^2 and percent change vs mean.
 */
export const linearTrend = (series) => {
  const vals = sanitizeSeries(series);
  const n = vals.length;
  if (n === 0) {
    return { slope: 0, intercept: 0, r2: 0, percentChangePerPeriod: 0, points: [] };
  }
  if (n === 1) {
    return {
      slope: 0,
      intercept: vals[0],
      r2: 0,
      percentChangePerPeriod: 0,
      points: [vals[0]],
    };
  }

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += i;
    sumY += vals[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let sxy = 0;
  let sst = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = i - meanX;
    const dy = vals[i] - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    sst += dy * dy;
  }

  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;

  let sse = 0;
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const fitted = intercept + slope * i;
    points.push(Number(Math.max(0, fitted).toFixed(4)));
    const err = vals[i] - fitted;
    sse += err * err;
  }

  let r2 = 0;
  if (sst > 1e-9) {
    r2 = Math.max(0, Math.min(1, 1 - sse / sst));
  }

  const percentChangePerPeriod =
    meanY > 1e-9 ? Number(((slope / meanY) * 100).toFixed(2)) : 0;

  return {
    slope: Number(slope.toFixed(4)),
    intercept: Number(intercept.toFixed(4)),
    r2: Number(r2.toFixed(4)),
    percentChangePerPeriod,
    points,
  };
};

/**
 * Ratio-to-average seasonal index across calendar months (0..11).
 * Accepts numeric arrays or objects `{ bucket: 'YYYY-MM', quantity | demand | value }`.
 */
export const seasonalIndex = (monthlySeries, options = {}) => {
  const minSeasonalMonths =
    Number(options.seasonalMinMonths ?? env.FORECAST_SEASONAL_MIN_MONTHS) || 24;

  if (!Array.isArray(monthlySeries) || monthlySeries.length < 12) {
    return null;
  }

  if (monthlySeries.length < minSeasonalMonths) {
    return {
      status: 'not_reliable',
      message: 'seasonal pattern not reliable yet',
      factors: null,
    };
  }

  const startMonthIndex = Math.max(0, Math.min(11, Number(options.startMonthIndex || 0)));
  const buckets = Array.from({ length: 12 }, () => ({ sum: 0, count: 0 }));
  let totalSum = 0;
  let totalCount = 0;

  monthlySeries.forEach((entry, idx) => {
    let val = 0;
    let monthIdx = (startMonthIndex + idx) % 12;

    if (typeof entry === 'object' && entry !== null) {
      val = Number(entry.quantity ?? entry.demand ?? entry.value ?? 0);
      if (typeof entry.bucket === 'string' && /^\d{4}-\d{2}/.test(entry.bucket)) {
        monthIdx = (Number(entry.bucket.slice(5, 7)) - 1 + 12) % 12;
      } else if (Number.isInteger(entry.monthIndex)) {
        monthIdx = (entry.monthIndex + 12) % 12;
      }
    } else {
      val = Number(entry);
    }

    const safeVal = Number.isFinite(val) && val >= 0 ? val : 0;
    buckets[monthIdx].sum += safeVal;
    buckets[monthIdx].count += 1;
    totalSum += safeVal;
    totalCount += 1;
  });

  const overallAvg = totalCount > 0 ? totalSum / totalCount : 0;
  const factors = buckets.map((b) => {
    if (overallAvg <= 1e-9 || b.count === 0) return 1;
    return Number((b.sum / b.count / overallAvg).toFixed(4));
  });

  return {
    status: 'ready',
    message: null,
    factors,
  };
};

const computeStepEstimateRaw = (prefix, options = {}) => {
  const window = Math.max(1, Number(options.window || 3));
  const vals = sanitizeSeries(prefix);
  if (vals.length === 0) return { rawEstimate: 0, method: 'wma' };

  const nonZeroCount = vals.filter((v) => v > 0).length;
  const zeroRatio = (vals.length - nonZeroCount) / vals.length;

  // Intermittent demand (> 60% zeros): use simple moving average of non-zero observations only
  if (zeroRatio > 0.6 && nonZeroCount > 0) {
    const nonZero = vals.filter((v) => v > 0);
    const maNonZero = movingAverage(nonZero, window);
    return {
      rawEstimate: Math.max(0, maNonZero[maNonZero.length - 1] || 0),
      method: 'wma_intermittent',
      intermittent: true,
    };
  }

  const wmaArr = weightedMovingAverage(vals, window);
  const lastWma = wmaArr[wmaArr.length - 1] ?? 0;

  if (options.seasonalFactors && Array.isArray(options.seasonalFactors) && options.seasonalFactors.length === 12) {
    const targetIdx =
      Number.isInteger(options.targetMonthIndex)
        ? ((options.targetMonthIndex % 12) + 12) % 12
        : ((Number(options.startMonthIndex || 0) + vals.length) % 12 + 12) % 12;
    const factor = Number(options.seasonalFactors[targetIdx] ?? 1);
    return {
      rawEstimate: Math.max(0, lastWma * factor),
      method: 'wma*seasonal',
      intermittent: false,
    };
  }

  const trend = linearTrend(vals);
  if (vals.length >= 8 && Math.abs(trend.r2) >= 0.5) {
    return {
      rawEstimate: Math.max(0, lastWma + trend.slope),
      method: 'wma+trend',
      intermittent: false,
    };
  }

  return {
    rawEstimate: Math.max(0, lastWma),
    method: 'wma',
    intermittent: false,
  };
};

/**
 * Rolling one-step-ahead backtest comparing our model against the naive last-period baseline.
 */
export const backtest = (series, options = {}) => {
  const vals = sanitizeSeries(series);
  if (vals.length < 2) {
    return {
      count: 0,
      mae: null,
      mape: null,
      smape: null,
      naiveMae: null,
      naiveMape: null,
      naiveSmape: null,
      beatsNaive: false,
      errorStdDev: null,
      rows: [],
    };
  }

  const startIdx = Math.min(3, Math.max(1, Math.floor(vals.length / 3)));
  const rows = [];
  const errors = [];
  let sumAbsErr = 0;
  let sumApe = 0;
  let apeCount = 0;
  let sumSape = 0;

  let naiveSumAbsErr = 0;
  let naiveSumApe = 0;
  let naiveApeCount = 0;
  let naiveSumSape = 0;

  const seasonalRes = options.seasonalResult || seasonalIndex(vals, options);
  const seasonalFactors = seasonalRes?.status === 'ready' ? seasonalRes.factors : null;

  for (let t = startIdx; t < vals.length; t += 1) {
    const prefix = vals.slice(0, t);
    const actual = vals[t];
    const targetMonthIndex =
      Number.isInteger(options.startMonthIndex) ? (options.startMonthIndex + t) % 12 : undefined;

    const { rawEstimate } = computeStepEstimateRaw(prefix, {
      ...options,
      seasonalFactors,
      targetMonthIndex,
    });
    const predicted = Math.max(0, rawEstimate);
    const naivePredicted = prefix[prefix.length - 1];

    const err = actual - predicted;
    const absErr = Math.abs(err);
    const naiveAbsErr = Math.abs(actual - naivePredicted);

    errors.push(err);
    sumAbsErr += absErr;
    naiveSumAbsErr += naiveAbsErr;

    if (actual > 0) {
      sumApe += (absErr / actual) * 100;
      apeCount += 1;
      naiveSumApe += (naiveAbsErr / actual) * 100;
      naiveApeCount += 1;
    }

    const denom = Math.abs(actual) + Math.abs(predicted);
    sumSape += denom > 0 ? ((2 * absErr) / denom) * 100 : 0;

    const naiveDenom = Math.abs(actual) + Math.abs(naivePredicted);
    naiveSumSape += naiveDenom > 0 ? ((2 * naiveAbsErr) / naiveDenom) * 100 : 0;

    rows.push({
      index: t,
      actual: Number(actual.toFixed(2)),
      predicted: Number(predicted.toFixed(2)),
      naive: Number(naivePredicted.toFixed(2)),
      absError: Number(absErr.toFixed(2)),
    });
  }

  const count = rows.length;
  const mae = count > 0 ? Number((sumAbsErr / count).toFixed(2)) : null;
  const mape = apeCount > 0 ? Number((sumApe / apeCount).toFixed(2)) : null;
  const smape = count > 0 ? Number((sumSape / count).toFixed(2)) : null;

  const naiveMae = count > 0 ? Number((naiveSumAbsErr / count).toFixed(2)) : null;
  const naiveMape = naiveApeCount > 0 ? Number((naiveSumApe / naiveApeCount).toFixed(2)) : null;
  const naiveSmape = count > 0 ? Number((naiveSumSape / count).toFixed(2)) : null;

  let errorStdDev = 0;
  if (count >= 2) {
    const meanErr = errors.reduce((s, e) => s + e, 0) / count;
    const variance = errors.reduce((s, e) => s + (e - meanErr) ** 2, 0) / (count - 1);
    errorStdDev = Number(Math.sqrt(variance).toFixed(4));
  } else {
    errorStdDev = null;
  }

  let beatsNaive = false;
  if (count > 0) {
    if (mape !== null && naiveMape !== null) {
      beatsNaive = mape <= naiveMape + 1e-6;
    } else if (mae !== null && naiveMae !== null) {
      beatsNaive = mae <= naiveMae + 1e-6;
    }
  }

  return {
    count,
    mae,
    mape,
    smape,
    naiveMae,
    naiveMape,
    naiveSmape,
    beatsNaive,
    errorStdDev,
    rows,
  };
};

/**
 * Compute next-period statistical estimate with 80% uncertainty range (where >=4 backtest points exist)
 * and naive-baseline gating.
 */
export const forecastNext = (series, options = {}) => {
  const vals = sanitizeSeries(series);
  if (vals.length === 0) {
    return {
      estimate: 0,
      low: null,
      high: null,
      method: 'wma',
      wideUncertainty: true,
      beatsNaive: false,
      fallbackOnly: true,
      intermittent: false,
      notice: 'No reliable pattern detected, showing recent average only',
    };
  }

  const seasonalRes = options.seasonalResult || seasonalIndex(vals, options);
  const seasonalFactors = seasonalRes?.status === 'ready' ? seasonalRes.factors : null;

  const stepRes = computeStepEstimateRaw(vals, {
    ...options,
    seasonalFactors,
    targetMonthIndex: options.targetMonthIndex,
  });

  const bt = options.backtestResult || backtest(vals, { ...options, seasonalResult: seasonalRes });
  const maArr = movingAverage(vals, options.window || 3);
  const fallbackEstimate = Math.ceil(Math.max(0, maArr[maArr.length - 1] ?? 0));

  // If backtest has points and our method loses to naive last-period baseline, fall back strictly to MA
  if (bt.count > 0 && !bt.beatsNaive && !stepRes.intermittent) {
    return {
      estimate: fallbackEstimate,
      low: null,
      high: null,
      method: 'ma_fallback',
      wideUncertainty: true,
      beatsNaive: false,
      fallbackOnly: true,
      intermittent: false,
      notice: 'No reliable pattern detected, showing recent average only',
    };
  }

  const roundedEstimate = stepRes.rawEstimate <= 0 ? 0 : Math.ceil(Math.max(0, stepRes.rawEstimate));

  if (bt.count < 4 || bt.errorStdDev === null) {
    return {
      estimate: roundedEstimate,
      low: null,
      high: null,
      method: stepRes.method,
      wideUncertainty: true,
      beatsNaive: bt.beatsNaive,
      fallbackOnly: false,
      intermittent: Boolean(stepRes.intermittent),
      notice: 'wide uncertainty',
    };
  }

  const halfBand = 1.28 * bt.errorStdDev;
  const low = Math.max(0, Math.floor(roundedEstimate - halfBand));
  const high = Math.ceil(roundedEstimate + halfBand);

  return {
    estimate: roundedEstimate,
    low,
    high,
    method: stepRes.method,
    wideUncertainty: false,
    beatsNaive: bt.beatsNaive,
    fallbackOnly: false,
    intermittent: Boolean(stepRes.intermittent),
    notice: null,
  };
};

/**
 * Classify reliability using minimum-sample thresholds, sparsity (>60% zeros), and backtest error.
 */
export const classifyReliability = (series, options = {}, configOverrides = {}) => {
  const vals = sanitizeSeries(series);
  const cfg = getForecastConfig(configOverrides);
  const granularity = options.granularity === 'week' ? 'week' : 'month';

  const minPeriods = granularity === 'week' ? cfg.minWeeks : cfg.minMonths;
  const minNonZero = granularity === 'week' ? cfg.minNonZeroWeeks : cfg.minNonZeroMonths;

  const nonZeroCount = vals.filter((v) => v > 0).length;
  if (vals.length < minPeriods || nonZeroCount < minNonZero) {
    return 'insufficient';
  }

  const zeroRatio = (vals.length - nonZeroCount) / vals.length;
  if (zeroRatio > 0.6) {
    return 'low';
  }

  const bt = options.backtestResult || backtest(vals, options);
  const errorPct = bt.mape ?? bt.smape;

  if (granularity === 'month' && vals.length >= 12 && errorPct !== null && errorPct <= 25) {
    return 'good';
  }
  if (errorPct !== null && errorPct <= 40) {
    return 'medium';
  }
  if (errorPct === null) {
    return vals.length >= 12 ? 'good' : 'medium';
  }
  return 'low';
};

/**
 * Determine trend direction conservatively so flat/noisy series stay "steady".
 */
export const trendDirection = (series) => {
  const vals = sanitizeSeries(series);
  if (vals.length < 3) return 'steady';

  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  if (mean <= 1e-9) return 'steady';

  const trend = linearTrend(vals);
  const relSlope = Math.abs(trend.slope) / mean;

  if (trend.r2 < 0.25 || relSlope < 0.03) {
    return 'steady';
  }
  return trend.slope > 0 ? 'rising' : 'falling';
};

// ---------------------------------------------------------------------------
// IST BUCKET HELPERS & ZERO-FILLING BETWEEN FIRST & LAST REAL ACTIVITY
// ---------------------------------------------------------------------------

const formatBucketKeyIST = (dateObj, granularity) => {
  const dt = DateTime.fromJSDate(new Date(dateObj), { zone: TIMEZONE });
  if (granularity === 'week') {
    return `${dt.weekYear}-W${String(dt.weekNumber).padStart(2, '0')}`;
  }
  return dt.toFormat('yyyy-MM');
};

const stepNextBucketIST = (dt, granularity) =>
  granularity === 'week' ? dt.plus({ weeks: 1 }) : dt.plus({ months: 1 });

const bucketStartFromKeyIST = (dateObj, granularity) => {
  const dt = DateTime.fromJSDate(new Date(dateObj), { zone: TIMEZONE });
  return granularity === 'week' ? dt.startOf('week') : dt.startOf('month');
};

const buildZeroFilledTimeline = (rawBuckets, granularity) => {
  if (!rawBuckets || rawBuckets.length === 0) return [];

  const sorted = [...rawBuckets].sort(
    (a, b) => new Date(a._id).getTime() - new Date(b._id).getTime()
  );

  const byKey = new Map();
  for (const row of sorted) {
    const key = formatBucketKeyIST(row._id, granularity);
    const prev = byKey.get(key) || { quantity: 0, count: 0 };
    byKey.set(key, {
      quantity: prev.quantity + Number(row.quantity || 0),
      count: prev.count + Number(row.count || 0),
    });
  }

  let cursor = bucketStartFromKeyIST(sorted[0]._id, granularity);
  const end = bucketStartFromKeyIST(sorted[sorted.length - 1]._id, granularity);

  const timeline = [];
  let safety = 0;
  while (cursor.toMillis() <= end.toMillis() && safety < 500) {
    safety += 1;
    const key = formatBucketKeyIST(cursor.toJSDate(), granularity);
    const hit = byKey.get(key);
    timeline.push({
      bucket: key,
      bucketStart: cursor.toISO(),
      quantity: hit ? hit.quantity : 0,
      count: hit ? hit.count : 0,
    });
    cursor = stepNextBucketIST(cursor, granularity);
  }

  return timeline;
};

const buildExplanationText = (series, reliability, nextForecast, trend, granularity) => {
  const unitLabel = granularity === 'week' ? 'weeks' : 'months';
  const periodWord = granularity === 'week' ? 'week' : 'month';

  if (reliability === 'insufficient') {
    return `Not enough historical ${unitLabel} yet to compute a statistical estimate.`;
  }

  const recentSlice = series.slice(-3);
  const recentAvg =
    recentSlice.length > 0
      ? Math.round(recentSlice.reduce((s, v) => s + v, 0) / recentSlice.length)
      : 0;

  if (nextForecast.intermittent) {
    return `Intermittent demand pattern detected; non-zero requests averaged around ${nextForecast.estimate} units.`;
  }

  if (nextForecast.fallbackOnly) {
    return `Requests averaged ${recentAvg} units over the last ${recentSlice.length} ${unitLabel}; no reliable trend or baseline improvement was found.`;
  }

  const pct = Math.abs(trend.percentChangePerPeriod);
  const trendPhrase =
    trend.slope > 0 && trend.r2 >= 0.25 && pct >= 3
      ? `rising about ${pct}% per ${periodWord}`
      : trend.slope < 0 && trend.r2 >= 0.25 && pct >= 3
      ? `easing about ${pct}% per ${periodWord}`
      : 'relatively steady';

  return `Requests averaged ${recentAvg} units over the last ${recentSlice.length} ${unitLabel} and are ${trendPhrase}.`;
};

const evaluateMedicineSeries = ({
  nameKey,
  displayName,
  timeline,
  granularity = 'month',
  config,
}) => {
  const demandSeries = timeline.map((p) => p.quantity);
  const nonZeroPeriods = demandSeries.filter((v) => v > 0).length;
  const needPeriods = granularity === 'week' ? config.minWeeks : config.minMonths;
  const needNonZero = granularity === 'week' ? config.minNonZeroWeeks : config.minNonZeroMonths;

  const startMonthIndex =
    timeline.length > 0
      ? DateTime.fromISO(timeline[0].bucketStart, { zone: TIMEZONE }).month - 1
      : 0;

  const seasonal =
    granularity === 'month'
      ? seasonalIndex(timeline, { ...config, startMonthIndex })
      : null;

  const bt = backtest(demandSeries, {
    window: 3,
    seasonalResult: seasonal,
    startMonthIndex,
  });

  const reliability = classifyReliability(
    demandSeries,
    { granularity, backtestResult: bt },
    config
  );

  const sufficient = reliability !== 'insufficient';
  const trend = linearTrend(demandSeries);
  const direction = trendDirection(demandSeries);
  const maLine = movingAverage(demandSeries, 3);

  const history = timeline.map((p, idx) => ({
    bucket: p.bucket,
    bucketStart: p.bucketStart,
    quantity: p.quantity,
    count: p.count,
    movingAverage: maLine[idx] ?? 0,
    trendValue: trend.points[idx] ?? 0,
  }));

  if (!sufficient) {
    return {
      nameKey,
      displayName: displayName || nameKey,
      status: 'insufficient_data',
      reliability: 'insufficient',
      progress: {
        have: Math.min(timeline.length, nonZeroPeriods),
        haveTotalBuckets: timeline.length,
        haveNonZero: nonZeroPeriods,
        need: needPeriods,
        needNonZero,
        unit: granularity === 'week' ? 'weeks' : 'months',
      },
      trendDirection: 'steady',
      nextPeriod: null,
      backtest: null,
      seasonal: granularity === 'month' ? seasonal : null,
      history,
      explanation: `Collected ${nonZeroPeriods} non-zero ${granularity}s across ${timeline.length} periods; at least ${needPeriods} ${granularity}s and ${needNonZero} non-zero periods are required.`,
    };
  }

  const nextPeriod = forecastNext(demandSeries, {
    window: 3,
    seasonalResult: seasonal,
    backtestResult: bt,
    startMonthIndex,
  });

  return {
    nameKey,
    displayName: displayName || nameKey,
    status: 'ready',
    reliability,
    intermittent: Boolean(nextPeriod.intermittent),
    progress: {
      have: timeline.length,
      haveNonZero: nonZeroPeriods,
      need: needPeriods,
      needNonZero,
      unit: granularity === 'week' ? 'weeks' : 'months',
    },
    trendDirection: direction,
    trend,
    nextPeriod,
    backtest: {
      count: bt.count,
      mae: bt.mae,
      mape: bt.mape,
      smape: bt.smape,
      naiveMae: bt.naiveMae,
      naiveMape: bt.naiveMape,
      naiveSmape: bt.naiveSmape,
      beatsNaive: bt.beatsNaive,
      rows: bt.rows,
    },
    seasonal: granularity === 'month' ? seasonal : null,
    history,
    explanation: buildExplanationText(demandSeries, reliability, nextPeriod, trend, granularity),
  };
};

// ---------------------------------------------------------------------------
// MONGOOSE AGGREGATIONS (Asia/Kolkata $dateTrunc) FOR NGO & ADMIN
// ---------------------------------------------------------------------------

const aggregateDemandByBucket = async ({ matchFilter = {}, granularity = 'month', nameKey = null }) => {
  const unit = granularity === 'week' ? 'week' : 'month';
  const truncSpec =
    unit === 'week'
      ? { date: '$createdAt', unit: 'week', startOfWeek: 'monday', timezone: TIMEZONE }
      : { date: '$createdAt', unit: 'month', timezone: TIMEZONE };

  const pipeline = [
    { $match: matchFilter },
    {
      $addFields: {
        _normName: {
          $ifNull: ['$medicineNameLower', { $toLower: '$medicineName' }],
        },
      },
    },
  ];

  if (nameKey) {
    pipeline.push({ $match: { _normName: nameKey } });
  }

  pipeline.push(
    {
      $group: {
        _id: {
          nameKey: '$_normName',
          bucket: { $dateTrunc: truncSpec },
        },
        displayName: { $first: '$medicineName' },
        quantity: { $sum: '$quantityNeeded' },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.bucket': 1 } }
  );

  return Request.aggregate(pipeline);
};

const aggregateSupplyByBucket = async ({ granularity = 'month', nameKey = null }) => {
  const unit = granularity === 'week' ? 'week' : 'month';
  const truncSpec =
    unit === 'week'
      ? { date: '$updatedAt', unit: 'week', startOfWeek: 'monday', timezone: TIMEZONE }
      : { date: '$updatedAt', unit: 'month', timezone: TIMEZONE };

  const pipeline = [
    {
      $match: {
        status: {
          $in: [
            MEDICINE_STATUS.APPROVED,
            MEDICINE_STATUS.RESERVED,
            MEDICINE_STATUS.TRANSFERRED,
          ],
        },
      },
    },
    {
      $addFields: {
        _normName: {
          $ifNull: ['$nameNormalized', '$nameLower'],
        },
      },
    },
  ];

  if (nameKey) {
    pipeline.push({ $match: { _normName: nameKey } });
  }

  pipeline.push(
    {
      $group: {
        _id: {
          nameKey: '$_normName',
          bucket: { $dateTrunc: truncSpec },
        },
        quantity: { $sum: '$quantity' },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.bucket': 1 } }
  );

  return Medicine.aggregate(pipeline);
};

const aggregateFulfilmentByBucket = async ({ granularity = 'month', nameKey = null }) => {
  const unit = granularity === 'week' ? 'week' : 'month';
  const truncSpec =
    unit === 'week'
      ? { date: '$items.receivedAt', unit: 'week', startOfWeek: 'monday', timezone: TIMEZONE }
      : { date: '$items.receivedAt', unit: 'month', timezone: TIMEZONE };

  const pipeline = [
    { $unwind: '$items' },
    {
      $match: {
        'items.status': TRANSFER_ITEM_STATUS.RECEIVED,
        'items.receivedAt': { $ne: null },
      },
    },
    {
      $addFields: {
        _normName: {
          $ifNull: ['$items.snapshot.nameNormalized', { $toLower: '$items.snapshot.name' }],
        },
      },
    },
  ];

  if (nameKey) {
    pipeline.push({ $match: { _normName: nameKey } });
  }

  pipeline.push(
    {
      $group: {
        _id: {
          nameKey: '$_normName',
          bucket: { $dateTrunc: truncSpec },
        },
        quantity: { $sum: { $ifNull: ['$items.receivedQuantity', '$items.snapshot.quantity'] } },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.bucket': 1 } }
  );

  return Transfer.aggregate(pipeline);
};

const computeDataHealth = async (matchFilter = {}, config) => {
  const [monthAgg, weekAgg, firstDoc] = await Promise.all([
    Request.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: {
            $dateTrunc: { date: '$createdAt', unit: 'month', timezone: TIMEZONE },
          },
        },
      },
      { $count: 'total' },
    ]),
    Request.aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: {
            $dateTrunc: {
              date: '$createdAt',
              unit: 'week',
              startOfWeek: 'monday',
              timezone: TIMEZONE,
            },
          },
        },
      },
      { $count: 'total' },
    ]),
    Request.findOne(matchFilter).sort({ createdAt: 1 }).select('createdAt').lean(),
  ]);

  const monthsWithData = monthAgg[0]?.total || 0;
  const weeksWithData = weekAgg[0]?.total || 0;

  return {
    monthsWithData,
    weeksWithData,
    minMonths: config.minMonths,
    minNonZeroMonths: config.minNonZeroMonths,
    minWeeks: config.minWeeks,
    minNonZeroWeeks: config.minNonZeroWeeks,
    seasonalMinMonths: config.seasonalMinMonths,
    sufficient: monthsWithData >= config.minMonths,
    weeklySufficient: weeksWithData >= config.minWeeks,
    firstActivityAt: firstDoc?.createdAt || null,
  };
};

// ---------------------------------------------------------------------------
// NGO ENDPOINTS (own organization only, privacy-strict)
// ---------------------------------------------------------------------------

export const getNgoForecastSummary = async (organizationId) => {
  const cfg = getForecastConfig();
  const sixMonthsAgo = DateTime.now().setZone(TIMEZONE).minus({ months: 6 }).toJSDate();

  const [dataHealth, reqAgg, receivedAgg, topMedicines] = await Promise.all([
    computeDataHealth({ organizationId }, cfg),
    Request.aggregate([
      { $match: { organizationId, createdAt: { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: null,
          requirementsCreated: { $sum: 1 },
          unitsRequested: { $sum: '$quantityNeeded' },
        },
      },
    ]),
    Transfer.aggregate([
      { $match: { organizationId } },
      { $unwind: '$items' },
      {
        $match: {
          'items.status': TRANSFER_ITEM_STATUS.RECEIVED,
          'items.receivedAt': { $gte: sixMonthsAgo },
        },
      },
      {
        $group: {
          _id: null,
          unitsReceived: {
            $sum: { $ifNull: ['$items.receivedQuantity', '$items.snapshot.quantity'] },
          },
        },
      },
    ]),
    Request.aggregate([
      { $match: { organizationId } },
      {
        $group: {
          _id: '$medicineNameLower',
          displayName: { $first: '$medicineName' },
          totalRequested: { $sum: '$quantityNeeded' },
          requestCount: { $sum: 1 },
        },
      },
      { $sort: { totalRequested: -1 } },
      { $limit: 5 },
    ]),
  ]);

  return {
    status: dataHealth.sufficient ? 'ready' : 'insufficient_data',
    progress: {
      have: dataHealth.monthsWithData,
      need: cfg.minMonths,
      unit: 'months',
    },
    dataHealth,
    totalsLast6Months: {
      requirementsCreated: reqAgg[0]?.requirementsCreated || 0,
      unitsRequested: reqAgg[0]?.unitsRequested || 0,
      unitsReceived: receivedAgg[0]?.unitsReceived || 0,
    },
    topRequestedMedicines: topMedicines.map((m) => ({
      nameKey: normalizeMedicineName(m._id || m.displayName) || m._id,
      displayName: m.displayName,
      totalRequested: m.totalRequested,
      requestCount: m.requestCount,
    })),
  };
};

export const getNgoForecastMedicines = async (
  organizationId,
  { granularity = 'month', limit = 20 } = {}
) => {
  const cfg = getForecastConfig();
  const cappedLimit = Math.min(cfg.maxMedicines, Math.max(1, Number(limit) || 20));
  const aliasMap = env.FEATURE_NAME_NORMALIZATION ? await getMergedAliasMap() : null;
  const dataHealth = await computeDataHealth({ organizationId }, cfg);

  const rawRows = await aggregateDemandByBucket({
    matchFilter: { organizationId },
    granularity,
  });

  const grouped = new Map();
  for (const row of rawRows) {
    const resolved = resolveForecastGroup(row._id.nameKey || row.displayName, row.displayName, aliasMap);
    const key = resolved.key;
    if (!grouped.has(key)) {
      grouped.set(key, {
        nameKey: key,
        displayName: resolved.displayName,
        totalRequested: 0,
        buckets: [],
      });
    }
    const entry = grouped.get(key);
    entry.totalRequested += Number(row.quantity || 0);
    entry.buckets.push({
      _id: row._id.bucket,
      quantity: row.quantity,
      count: row.count,
    });
  }

  const medicines = Array.from(grouped.values())
    .sort((a, b) => b.totalRequested - a.totalRequested)
    .slice(0, cappedLimit)
    .map((g) => {
      const timeline = buildZeroFilledTimeline(g.buckets, granularity);
      const evaluated = evaluateMedicineSeries({
        nameKey: g.nameKey,
        displayName: g.displayName,
        timeline,
        granularity,
        config: cfg,
      });
      return {
        ...evaluated,
        totalRequested: g.totalRequested,
      };
    });

  const anySufficient = medicines.some((m) => m.status === 'ready');

  return {
    status: anySufficient ? 'ready' : 'insufficient_data',
    granularity,
    progress: {
      have: granularity === 'week' ? dataHealth.weeksWithData : dataHealth.monthsWithData,
      need: granularity === 'week' ? cfg.minWeeks : cfg.minMonths,
      unit: granularity === 'week' ? 'weeks' : 'months',
    },
    dataHealth,
    medicines,
  };
};

export const getNgoForecastMedicineDetail = async (
  organizationId,
  rawNameKey,
  { granularity = 'month' } = {}
) => {
  const cfg = getForecastConfig();
  const aliasMap = env.FEATURE_NAME_NORMALIZATION ? await getMergedAliasMap() : null;
  const targetResolved = resolveForecastGroup(rawNameKey, rawNameKey, aliasMap);
  const targetKey = targetResolved.key;

  const rawRows = await aggregateDemandByBucket({
    matchFilter: { organizationId },
    granularity,
  });

  const matching = rawRows.filter(
    (r) => resolveForecastGroup(r._id.nameKey || r.displayName, r.displayName, aliasMap).key === targetKey
  );

  if (matching.length === 0) {
    return null;
  }

  const timeline = buildZeroFilledTimeline(
    matching.map((r) => ({ _id: r._id.bucket, quantity: r.quantity, count: r.count })),
    granularity
  );

  return evaluateMedicineSeries({
    nameKey: targetKey,
    displayName: matching[0].displayName,
    timeline,
    granularity,
    config: cfg,
  });
};

// ---------------------------------------------------------------------------
// ADMIN PLATFORM FORECASTS & GAP ANALYSIS
// ---------------------------------------------------------------------------

export const getAdminForecastSummary = async () => {
  const cfg = getForecastConfig();
  const sixMonthsAgo = DateTime.now().setZone(TIMEZONE).minus({ months: 6 }).toJSDate();

  const [dataHealth, medsResult, reqAgg, supplyAgg, activeOrgs] = await Promise.all([
    computeDataHealth({}, cfg),
    getAdminForecastMedicines({ granularity: 'month', limit: cfg.maxMedicines }),
    Request.aggregate([
      { $match: { createdAt: { $gte: sixMonthsAgo } } },
      { $group: { _id: null, requirementsCreated: { $sum: 1 }, unitsRequested: { $sum: '$quantityNeeded' } } },
    ]),
    Medicine.aggregate([
      {
        $match: {
          status: { $in: [MEDICINE_STATUS.APPROVED, MEDICINE_STATUS.RESERVED, MEDICINE_STATUS.TRANSFERRED] },
          updatedAt: { $gte: sixMonthsAgo },
        },
      },
      { $group: { _id: null, unitsApproved: { $sum: '$quantity' } } },
    ]),
    Request.distinct('organizationId', { createdAt: { $gte: sixMonthsAgo } }),
  ]);

  const readyMeds = medsResult.medicines.filter((m) => m.status === 'ready');
  const reliableForTrends = readyMeds.filter(
    (m) => m.reliability === 'medium' || m.reliability === 'good'
  );

  const rising = reliableForTrends
    .filter((m) => m.trendDirection === 'rising')
    .sort((a, b) => (b.trend?.percentChangePerPeriod || 0) - (a.trend?.percentChangePerPeriod || 0))
    .slice(0, 5)
    .map((m) => ({
      nameKey: m.nameKey,
      displayName: m.displayName,
      reliability: m.reliability,
      percentChangePerPeriod: m.trend?.percentChangePerPeriod || 0,
      estimate: m.nextPeriod?.estimate ?? null,
    }));

  const falling = reliableForTrends
    .filter((m) => m.trendDirection === 'falling')
    .sort((a, b) => (a.trend?.percentChangePerPeriod || 0) - (b.trend?.percentChangePerPeriod || 0))
    .slice(0, 5)
    .map((m) => ({
      nameKey: m.nameKey,
      displayName: m.displayName,
      reliability: m.reliability,
      percentChangePerPeriod: m.trend?.percentChangePerPeriod || 0,
      estimate: m.nextPeriod?.estimate ?? null,
    }));

  return {
    status: dataHealth.sufficient ? 'ready' : 'insufficient_data',
    progress: {
      have: dataHealth.monthsWithData,
      need: cfg.minMonths,
      unit: 'months',
    },
    dataHealth,
    totalsLast6Months: {
      requirementsCreated: reqAgg[0]?.requirementsCreated || 0,
      unitsRequested: reqAgg[0]?.unitsRequested || 0,
      unitsApproved: supplyAgg[0]?.unitsApproved || 0,
      activeOrganizations: activeOrgs.length,
    },
    medicinesWithSufficientData: readyMeds.length,
    topRising: rising,
    topFalling: falling,
  };
};

export const getAdminForecastMedicines = async ({
  granularity = 'month',
  limit = 25,
  search = '',
} = {}) => {
  const cfg = getForecastConfig();
  const cappedLimit = Math.min(cfg.maxMedicines, Math.max(1, Number(limit) || 25));
  const aliasMap = env.FEATURE_NAME_NORMALIZATION ? await getMergedAliasMap() : null;
  const searchResolved = search ? resolveForecastGroup(search, search, aliasMap) : null;
  const searchNorm = search ? (searchResolved?.key || normalizeMedicineName(search) || search.toLowerCase().trim()) : '';

  const [dataHealth, demandRaw, supplyRaw] = await Promise.all([
    computeDataHealth({}, cfg),
    aggregateDemandByBucket({ matchFilter: {}, granularity }),
    aggregateSupplyByBucket({ granularity }),
  ]);

  const demandMap = new Map();
  for (const row of demandRaw) {
    const resolved = resolveForecastGroup(row._id.nameKey || row.displayName, row.displayName, aliasMap);
    const key = resolved.key;
    if (!key) continue;
    if (
      searchNorm &&
      !key.includes(searchNorm) &&
      !String(resolved.displayName || '').toLowerCase().includes(searchNorm) &&
      !String(row.displayName || '').toLowerCase().includes(search.toLowerCase().trim()) &&
      !(env.FEATURE_NAME_NORMALIZATION && similarity(searchNorm, key) >= 0.88)
    ) {
      continue;
    }
    if (!demandMap.has(key)) {
      demandMap.set(key, { nameKey: key, displayName: resolved.displayName, totalDemand: 0, buckets: [] });
    }
    const e = demandMap.get(key);
    e.totalDemand += Number(row.quantity || 0);
    e.buckets.push({ _id: row._id.bucket, quantity: row.quantity, count: row.count });
  }

  const supplyMap = new Map();
  for (const row of supplyRaw) {
    const resolved = resolveForecastGroup(row._id.nameKey, row._id.nameKey, aliasMap);
    const key = resolved.key;
    if (!key) continue;
    if (!supplyMap.has(key)) {
      supplyMap.set(key, { totalSupply: 0, buckets: [] });
    }
    const e = supplyMap.get(key);
    e.totalSupply += Number(row.quantity || 0);
    e.buckets.push({ _id: row._id.bucket, quantity: row.quantity, count: row.count });
  }

  const medicines = Array.from(demandMap.values())
    .sort((a, b) => b.totalDemand - a.totalDemand)
    .slice(0, cappedLimit)
    .map((dEntry) => {
      const demandTimeline = buildZeroFilledTimeline(dEntry.buckets, granularity);
      const demandEval = evaluateMedicineSeries({
        nameKey: dEntry.nameKey,
        displayName: dEntry.displayName,
        timeline: demandTimeline,
        granularity,
        config: cfg,
      });

      const sEntry = supplyMap.get(dEntry.nameKey);
      const supplyTimeline = sEntry ? buildZeroFilledTimeline(sEntry.buckets, granularity) : [];
      const supplySeries = supplyTimeline.map((p) => p.quantity);
      const supplyReliability = classifyReliability(supplySeries, { granularity }, cfg);

      // Merge supply onto demand buckets for aligned charting
      const supplyByBucket = new Map(supplyTimeline.map((s) => [s.bucket, s.quantity]));
      const alignedHistory = demandEval.history.map((h) => ({
        ...h,
        supplyQuantity: supplyByBucket.get(h.bucket) || 0,
      }));

      // Gap classification ONLY when BOTH demand & supply meet minimum-data rules
      let gapStatus = 'insufficient data';
      let gapUnits = null;
      if (demandEval.status === 'ready' && supplyReliability !== 'insufficient') {
        const recentDemandSum = demandTimeline.slice(-6).reduce((s, p) => s + p.quantity, 0);
        const recentSupplySum = demandTimeline
          .slice(-6)
          .reduce((s, p) => s + (supplyByBucket.get(p.bucket) || 0), 0);
        gapUnits = recentDemandSum - recentSupplySum;
        const threshold = Math.max(10, Math.round(recentDemandSum * 0.1));
        if (gapUnits > threshold) {
          gapStatus = 'likely shortage';
        } else if (gapUnits < -threshold) {
          gapStatus = 'likely surplus';
        } else {
          gapStatus = 'balanced';
        }
      }

      return {
        ...demandEval,
        history: alignedHistory,
        totalDemand: dEntry.totalDemand,
        totalSupply: sEntry?.totalSupply || 0,
        supplyReliability,
        gapStatus,
        gapUnits,
      };
    });

  const anySufficient = medicines.some((m) => m.status === 'ready');

  return {
    status: anySufficient ? 'ready' : 'insufficient_data',
    granularity,
    progress: {
      have: granularity === 'week' ? dataHealth.weeksWithData : dataHealth.monthsWithData,
      need: granularity === 'week' ? cfg.minWeeks : cfg.minMonths,
      unit: granularity === 'week' ? 'weeks' : 'months',
    },
    dataHealth,
    medicines,
  };
};

export const getAdminForecastMedicineDetail = async (
  rawNameKey,
  { granularity = 'month' } = {}
) => {
  const cfg = getForecastConfig();
  const aliasMap = env.FEATURE_NAME_NORMALIZATION ? await getMergedAliasMap() : null;
  const targetResolved = resolveForecastGroup(rawNameKey, rawNameKey, aliasMap);
  const targetKey = targetResolved.key;
  const relatedKeys =
    aliasMap && targetKey
      ? getRelatedGenericTerms(targetKey, aliasMap).siblingKeys
      : [targetKey];
  const matchKeys = Array.from(new Set([targetKey, ...relatedKeys].filter(Boolean)));

  const [demandAll, supplyRaw, fulfilmentRaw, orgContributionAgg] = await Promise.all([
    aggregateDemandByBucket({ matchFilter: {}, granularity }),
    aggregateSupplyByBucket({ granularity }),
    aggregateFulfilmentByBucket({ granularity }),
    Request.aggregate([
      {
        $addFields: {
          _normName: { $ifNull: ['$medicineNameLower', { $toLower: '$medicineName' }] },
        },
      },
      {
        $match: {
          $or: [{ _normName: { $in: matchKeys } }, { genericKey: targetKey }],
        },
      },
      {
        $group: {
          _id: '$organizationId',
          quantity: { $sum: '$quantityNeeded' },
        },
      },
      { $sort: { quantity: -1 } },
    ]),
  ]);

  const demandMatching = demandAll.filter(
    (r) => resolveForecastGroup(r._id.nameKey || r.displayName, r.displayName, aliasMap).key === targetKey
  );
  if (demandMatching.length === 0) return null;

  const supplyMatching = supplyRaw.filter(
    (r) => resolveForecastGroup(r._id.nameKey, r._id.nameKey, aliasMap).key === targetKey
  );
  const fulfilmentMatching = fulfilmentRaw.filter(
    (r) => resolveForecastGroup(r._id.nameKey, r._id.nameKey, aliasMap).key === targetKey
  );

  const demandTimeline = buildZeroFilledTimeline(
    demandMatching.map((r) => ({ _id: r._id.bucket, quantity: r.quantity, count: r.count })),
    granularity
  );
  const supplyTimeline = buildZeroFilledTimeline(
    supplyMatching.map((r) => ({ _id: r._id.bucket, quantity: r.quantity, count: r.count })),
    granularity
  );
  const fulfilmentTimeline = buildZeroFilledTimeline(
    fulfilmentMatching.map((r) => ({ _id: r._id.bucket, quantity: r.quantity, count: r.count })),
    granularity
  );

  const supplyMap = new Map(supplyTimeline.map((p) => [p.bucket, p.quantity]));
  const fulfilmentMap = new Map(fulfilmentTimeline.map((p) => [p.bucket, p.quantity]));

  const evaluated = evaluateMedicineSeries({
    nameKey: targetKey,
    displayName: demandMatching[0].displayName,
    timeline: demandTimeline,
    granularity,
    config: cfg,
  });

  const history = evaluated.history.map((h) => ({
    ...h,
    supplyQuantity: supplyMap.get(h.bucket) || 0,
    fulfilmentQuantity: fulfilmentMap.get(h.bucket) || 0,
  }));

  // Per-organization contribution shares (hide names when fewer than minCityContributors organizations contribute)
  const totalOrgQty = orgContributionAgg.reduce((s, r) => s + Number(r.quantity || 0), 0);
  const showOrgNames = orgContributionAgg.length >= cfg.minCityContributors;
  let orgContributions = [];
  if (showOrgNames && totalOrgQty > 0) {
    const orgDocs = await Organization.find({
      _id: { $in: orgContributionAgg.map((r) => r._id) },
    })
      .select('name')
      .lean();
    const orgNameMap = new Map(orgDocs.map((o) => [String(o._id), o.name]));
    orgContributions = orgContributionAgg.map((r) => ({
      label: orgNameMap.get(String(r._id)) || 'Verified organization',
      percentage: Number(((Number(r.quantity || 0) / totalOrgQty) * 100).toFixed(1)),
    }));
  } else if (totalOrgQty > 0) {
    orgContributions = orgContributionAgg.map((r, idx) => ({
      label: `Organization #${idx + 1}`,
      percentage: Number(((Number(r.quantity || 0) / totalOrgQty) * 100).toFixed(1)),
    }));
  }

  return {
    ...evaluated,
    history,
    organizationCount: orgContributionAgg.length,
    organizationNamesHidden: !showOrgNames,
    organizationContributions: orgContributions,
  };
};

export const getAdminForecastGeo = async () => {
  const cfg = getForecastConfig();
  const sixMonthsAgo = DateTime.now().setZone(TIMEZONE).minus({ months: 6 }).toJSDate();

  const agg = await Request.aggregate([
    { $match: { createdAt: { $gte: sixMonthsAgo } } },
    {
      $lookup: {
        from: 'organizations',
        localField: 'organizationId',
        foreignField: '_id',
        as: 'org',
      },
    },
    { $unwind: '$org' },
    {
      $group: {
        _id: {
          cityLower: { $toLower: '$org.city' },
          state: '$org.state',
        },
        city: { $first: '$org.city' },
        state: { $first: '$org.state' },
        organizationIds: { $addToSet: '$organizationId' },
        totalRequested: { $sum: '$quantityNeeded' },
        requirementCount: { $sum: 1 },
      },
    },
    {
      $addFields: {
        contributors: { $size: '$organizationIds' },
      },
    },
    { $sort: { totalRequested: -1 } },
  ]);

  const safeCities = [];
  let hiddenCitiesCount = 0;

  for (const row of agg) {
    if (row.contributors >= cfg.minCityContributors) {
      safeCities.push({
        city: row.city,
        state: row.state,
        contributors: row.contributors,
        totalRequested: row.totalRequested,
        requirementCount: row.requirementCount,
      });
    } else {
      hiddenCitiesCount += 1;
    }
  }

  return {
    minContributors: cfg.minCityContributors,
    status: safeCities.length > 0 ? 'ready' : 'insufficient_data',
    cities: safeCities,
    hiddenCitiesCount,
    notice:
      hiddenCitiesCount > 0
        ? `Cities with fewer than ${cfg.minCityContributors} contributing organizations are omitted ("Not enough data to show safely").`
        : null,
  };
};

export const buildAdminForecastCsv = async ({ granularity = 'month', adminId, req }) => {
  const maxRows = Math.max(1, Number(env.REPORT_MAX_ROWS_CSV) || 5000);
  const data = await getAdminForecastMedicines({ granularity, limit: Math.min(env.FORECAST_MAX_MEDICINES, maxRows) });

  const header = [
    'Medicine',
    'Reliability',
    'Last 3 Periods Demand',
    'Estimate',
    'Method',
    'Backtest Error (%)',
    'Gap Classification',
  ].join(',');

  const lines = [header];
  const rows = data.medicines.slice(0, maxRows);

  for (const m of rows) {
    const last3 = (m.history || []).slice(-3).reduce((s, p) => s + Number(p.quantity || 0), 0);
    const estimateVal = m.nextPeriod ? String(m.nextPeriod.estimate) : 'insufficient_data';
    const methodVal = m.nextPeriod ? m.nextPeriod.method : 'none';
    const errVal =
      m.backtest && (m.backtest.mape !== null || m.backtest.smape !== null)
        ? String(m.backtest.mape ?? m.backtest.smape)
        : '';

    const cells = [
      sanitizeCsvCell(m.displayName || m.nameKey),
      sanitizeCsvCell(m.reliability),
      sanitizeCsvCell(last3),
      sanitizeCsvCell(estimateVal),
      sanitizeCsvCell(methodVal),
      sanitizeCsvCell(errVal),
      sanitizeCsvCell(m.gapStatus || 'insufficient data'),
    ];
    lines.push(cells.join(','));
  }

  await AuditLog.create({
    userId: adminId,
    actorType: 'user',
    action: AUDIT_ACTIONS.REPORT_GENERATED,
    ip: req?.ip || null,
    userAgent: req?.headers?.['user-agent'] || null,
    meta: {
      reportType: 'demand_forecast_csv',
      granularity,
      rowCount: rows.length,
    },
  });

  return `\uFEFF${lines.join('\r\n')}`;
};

export default {
  clearForecastCache,
  getForecastCached,
  getForecastConfig,
  movingAverage,
  weightedMovingAverage,
  linearTrend,
  seasonalIndex,
  backtest,
  forecastNext,
  classifyReliability,
  trendDirection,
  getNgoForecastSummary,
  getNgoForecastMedicines,
  getNgoForecastMedicineDetail,
  getAdminForecastSummary,
  getAdminForecastMedicines,
  getAdminForecastMedicineDetail,
  getAdminForecastGeo,
  buildAdminForecastCsv,
};
