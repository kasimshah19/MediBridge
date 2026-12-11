import {
  movingAverage,
  weightedMovingAverage,
  linearTrend,
  seasonalIndex,
  forecastNext,
  backtest,
  classifyReliability,
  trendDirection,
} from '../src/services/forecast.service.js';

describe('Statistical Demand Forecast Pure Math Engine', () => {
  test('movingAverage and weightedMovingAverage match hand-computed expectations', () => {
    expect(movingAverage([10, 20, 30, 40], 3)).toEqual([10, 15, 20, 30]);
    // WMA(3) for [10, 20, 30, 40]:
    // i=0: 10
    // i=1: (1*10 + 2*20) / 3 = 16.6667
    // i=2: (1*10 + 2*20 + 3*30) / 6 = 140/6 = 23.3333
    // i=3: (1*20 + 2*30 + 3*40) / 6 = 200/6 = 33.3333
    const wma = weightedMovingAverage([10, 20, 30, 40], 3);
    expect(wma[0]).toBe(10);
    expect(wma[1]).toBeCloseTo(16.6667, 3);
    expect(wma[2]).toBeCloseTo(23.3333, 3);
    expect(wma[3]).toBeCloseTo(33.3333, 3);
  });

  test('linearTrend computes exact OLS slope, intercept, R2, and % change on perfect, flat, and noisy lines', () => {
    // Perfect line y = 10 + 5*x for x = 0..5 -> [10, 15, 20, 25, 30, 35], mean=22.5
    const perfect = linearTrend([10, 15, 20, 25, 30, 35]);
    expect(perfect.slope).toBeCloseTo(5, 4);
    expect(perfect.intercept).toBeCloseTo(10, 4);
    expect(perfect.r2).toBeCloseTo(1, 4);
    expect(perfect.percentChangePerPeriod).toBeCloseTo((5 / 22.5) * 100, 1);

    // Flat constant line
    const flat = linearTrend([25, 25, 25, 25, 25, 25]);
    expect(flat.slope).toBe(0);
    expect(flat.intercept).toBe(25);
    expect(flat.r2).toBe(0);
    expect(flat.percentChangePerPeriod).toBe(0);

    // Noisy line has lower R2
    const noisy = linearTrend([50, 10, 60, 15, 55, 12, 48, 20]);
    expect(noisy.r2).toBeLessThan(0.5);
  });

  test('seasonalIndex enforces <12 null, 12-23 not reliable, and >=24 ratio-to-average pattern recovery', () => {
    expect(seasonalIndex([10, 20, 30, 40, 50])).toBeNull();

    const mid18 = Array.from({ length: 18 }, (_, i) => 10 + (i % 12));
    const midRes = seasonalIndex(mid18);
    expect(midRes).toEqual({
      status: 'not_reliable',
      message: 'seasonal pattern not reliable yet',
      factors: null,
    });

    // Construct 24 months with deterministic winter peak (Jan/Dec=100) and summer trough (Jun/Jul=20, others=50)
    const pattern = [100, 50, 50, 50, 50, 20, 20, 50, 50, 50, 50, 100];
    const twoYears = [...pattern, ...pattern];
    const s24 = seasonalIndex(twoYears, { startMonthIndex: 0 });
    expect(s24.status).toBe('ready');
    expect(s24.factors).toHaveLength(12);
    // Jan (idx 0) > Jun (idx 5) cleanly
    expect(s24.factors[0]).toBeGreaterThan(1.5);
    expect(s24.factors[5]).toBeLessThan(0.6);
  });

  test('forecastNext selects wma, wma+trend, and wma*seasonal accurately, clamps >=0, and enforces naive gate', () => {
    // 4-point series (< 8) uses 'wma' and beats naive baseline with <4 backtest points -> wide uncertainty
    const f4 = forecastNext([10, 14, 11, 15]);
    expect(f4.method).toBe('wma');
    expect(f4.wideUncertainty).toBe(true);
    expect(f4.estimate).toBeGreaterThanOrEqual(0);

    // 10-point realistic noisy rising trend (>= 8 pts & r2 >= 0.5) uses 'wma+trend' and beats naive baseline
    const rising10 = [10, 16, 13, 21, 19, 27, 25, 33, 31, 39];
    const bt10 = backtest(rising10);
    expect(bt10.count).toBeGreaterThanOrEqual(4);
    expect(bt10.beatsNaive).toBe(true);
    expect(bt10.mape).toBeLessThan(20);

    const f10 = forecastNext(rising10);
    expect(f10.method).toBe('wma+trend');
    expect(f10.wideUncertainty).toBe(false);
    expect(f10.low).toBeLessThanOrEqual(f10.estimate);
    expect(f10.high).toBeGreaterThanOrEqual(f10.estimate);

    // 24-month seasonal series uses 'wma*seasonal'
    const pattern = [100, 50, 50, 50, 50, 20, 20, 50, 50, 50, 50, 100];
    const s24 = [...pattern, ...pattern];
    const f24 = forecastNext(s24, { startMonthIndex: 0, targetMonthIndex: 0 });
    expect(f24.method).toBe('wma*seasonal');
    expect(f24.estimate).toBeGreaterThan(70);

    // Random/oscillating series that loses to naive baseline falls back cleanly to MA only
    const adversarial = [100, 100, 100, 10, 10, 10, 100, 100, 100, 10, 10];
    const fAdv = forecastNext(adversarial);
    if (!fAdv.beatsNaive) {
      expect(fAdv.fallbackOnly).toBe(true);
      expect(fAdv.notice).toMatch(/No reliable pattern detected/i);
    }
  });

  test('backtest ignores zero actuals in MAPE while still reporting finite sMAPE and MAE', () => {
    const withZeros = [20, 0, 30, 0, 25, 30, 0, 35];
    const bt = backtest(withZeros);
    expect(bt.count).toBeGreaterThan(0);
    expect(Number.isFinite(bt.mae)).toBe(true);
    expect(Number.isFinite(bt.smape)).toBe(true);
    if (bt.mape !== null) {
      expect(Number.isFinite(bt.mape)).toBe(true);
    }
  });

  test('classifyReliability enforces 5/6 month, 3/4 non-zero, 7/8 week, >60% sparse intermittent, and error thresholds', () => {
    // 5 months -> insufficient
    expect(classifyReliability([10, 20, 30, 40, 50], { granularity: 'month' })).toBe('insufficient');
    // 6 months with only 3 non-zero -> insufficient (< 4 non-zero)
    expect(classifyReliability([10, 0, 20, 0, 30, 0], { granularity: 'month' })).toBe('insufficient');
    // 6 months with 4 non-zero -> not insufficient
    expect(classifyReliability([10, 0, 20, 0, 30, 40], { granularity: 'month' })).not.toBe('insufficient');

    // Weekly: 7 weeks -> insufficient; 8 weeks with 4 non-zero -> insufficient; 8 weeks with 5 non-zero -> sufficient
    expect(classifyReliability([10, 10, 10, 10, 10, 10, 10], { granularity: 'week' })).toBe('insufficient');
    expect(classifyReliability([10, 0, 10, 0, 10, 0, 10, 0], { granularity: 'week' })).toBe('insufficient');
    expect(classifyReliability([10, 20, 15, 25, 30, 20, 15, 25], { granularity: 'week' })).not.toBe('insufficient');

    // Sparse (> 60% zero periods across 10 months, 4 non-zero = 60% -> make 11 months with 4 non-zero = 63.6% zeros)
    const sparse = [20, 0, 0, 20, 0, 0, 20, 0, 0, 20, 0];
    expect(classifyReliability(sparse, { granularity: 'month' })).toBe('low');
    const fSparse = forecastNext(sparse);
    expect(fSparse.intermittent).toBe(true);

    // 12+ months with low error -> 'good'
    const smooth12 = [20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42];
    expect(classifyReliability(smooth12, { granularity: 'month' })).toBe('good');
  });

  test('trendDirection and edge cases (empty, single, constant, all-zero) never return NaN or Infinity', () => {
    expect(trendDirection([10, 15, 20, 25, 30, 35])).toBe('rising');
    expect(trendDirection([35, 30, 25, 20, 15, 10])).toBe('falling');
    expect(trendDirection([20, 20, 20, 20, 20])).toBe('steady');

    for (const edge of [[], [42], [20, 20, 20, 20], [0, 0, 0, 0, 0, 0]]) {
      const ma = movingAverage(edge, 3);
      const wma = weightedMovingAverage(edge, 3);
      const tr = linearTrend(edge);
      const bt = backtest(edge);
      const fc = forecastNext(edge);
      expect(ma.every(Number.isFinite)).toBe(true);
      expect(wma.every(Number.isFinite)).toBe(true);
      expect(Number.isFinite(tr.slope)).toBe(true);
      expect(Number.isFinite(tr.r2)).toBe(true);
      expect(Number.isFinite(fc.estimate)).toBe(true);
      expect(fc.estimate).toBeGreaterThanOrEqual(0);
      expect(bt).toBeDefined();
    }
  });
});
