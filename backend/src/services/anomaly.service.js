import env from '../config/env.js';
import {
  ANOMALY_DETECTOR_THRESHOLDS,
  ANOMALY_SEVERITIES,
  ANOMALY_STATUSES,
  ANOMALY_TYPES,
  AUDIT_ACTIONS,
  DONATION_STATUS,
  MEDICINE_STATUS,
  NOTIFICATION_TYPES,
  ORG_STATUS,
  CLAIM_INITIATOR,
  CLAIM_STATUS,
  TRANSFER_STATUS,
  ROLES,
} from '../config/constants.js';
import AnomalyAlert from '../models/AnomalyAlert.js';
import AuditLog from '../models/AuditLog.js';
import Claim from '../models/Claim.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Organization from '../models/Organization.js';
import Request from '../models/Request.js';
import Transfer from '../models/Transfer.js';
import User from '../models/User.js';
import Verification from '../models/Verification.js';
import { nowIST } from '../utils/dates.js';
import { generateAnomalyAlertCode } from '../utils/generateId.js';
import recordAuditLog from './audit.service.js';
import { notify } from './notification.service.js';

function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

export function computeMedianValue(nums = []) {
  const clean = (nums || []).filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (clean.length === 0) return 0;
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function computeRobustStats(values = []) {
  const clean = (values || []).filter((n) => typeof n === 'number' && Number.isFinite(n));
  const n = clean.length;
  if (n === 0) {
    return { n: 0, mean: 0, std: 0, median: 0, mad: 0 };
  }
  const mean = clean.reduce((acc, v) => acc + v, 0) / n;
  const variance = clean.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  const median = computeMedianValue(clean);
  const absDevs = clean.map((v) => Math.abs(v - median));
  const mad = computeMedianValue(absDevs);
  return {
    n,
    mean: round2(mean),
    std: round2(std),
    median: round2(median),
    mad: round2(mad),
  };
}

/**
 * Evaluates a current scalar observation against a trailing daily series using mean/std z-score
 * with a deterministic MAD / zero-variance floor fallback when dispersion is 0.
 */
export function evaluateSpikeAgainstBaseline({
  baselineSeries = [],
  todayValue = 0,
  minBaselineDays = env.ANOMALY_MIN_BASELINE_DAYS || ANOMALY_DETECTOR_THRESHOLDS.MIN_BASELINE_DAYS,
  minTodayCount = 5,
  zThreshold = env.ANOMALY_Z_THRESHOLD || ANOMALY_DETECTOR_THRESHOLDS.Z_SCORE_THRESHOLD,
  zeroVarMultiplier = ANOMALY_DETECTOR_THRESHOLDS.ZERO_VAR_MULTIPLIER,
  maxBaselineValue = null,
} = {}) {
  const stats = computeRobustStats(baselineSeries);
  if (stats.n < minBaselineDays) {
    return {
      triggered: false,
      reason: 'insufficient_baseline',
      baselineDays: stats.n,
      mean: stats.mean,
      std: stats.std,
      median: stats.median,
      zScore: 0,
      thresholdValue: minTodayCount,
    };
  }

  if (todayValue < minTodayCount) {
    return {
      triggered: false,
      reason: 'below_min_count',
      baselineDays: stats.n,
      mean: stats.mean,
      std: stats.std,
      median: stats.median,
      zScore: 0,
      thresholdValue: minTodayCount,
    };
  }

  let zScore = 0;
  let thresholdValue = minTodayCount;
  let usedFallback = false;

  if (stats.std > 1e-9) {
    zScore = round2((todayValue - stats.mean) / stats.std);
    const rawThresh = Math.max(minTodayCount, stats.mean + zThreshold * stats.std);
    thresholdValue =
      typeof maxBaselineValue === 'number' ? Math.min(maxBaselineValue, round2(rawThresh)) : round2(rawThresh);
  } else if (stats.mad > 1e-9) {
    usedFallback = true;
    const scaledMad = 1.4826 * stats.mad;
    zScore = round2((0.6745 * (todayValue - stats.median)) / scaledMad);
    thresholdValue = round2(Math.max(minTodayCount, stats.median + (zThreshold * scaledMad) / 0.6745));
  } else {
    usedFallback = true;
    // Constant baseline (std === 0 && mad === 0): use zero-variance multiplier guard cleanly
    const floorThresh = Math.max(minTodayCount, Math.max(1, stats.median) * zeroVarMultiplier);
    thresholdValue =
      typeof maxBaselineValue === 'number'
        ? Math.min(maxBaselineValue, round2(floorThresh))
        : round2(floorThresh);
    zScore = todayValue >= thresholdValue ? zThreshold : 0;
  }

  const triggered = zScore >= zThreshold;

  return {
    triggered,
    reason: triggered ? (usedFallback ? 'zero_variance_fallback_spike' : 'z_score_spike') : 'within_baseline',
    baselineDays: stats.n,
    mean: stats.mean,
    std: stats.std,
    median: stats.median,
    zScore,
    thresholdValue,
  };
}

/** (a) Submission spike detector */
export function detectSubmissionSpike({
  dailyCounts = [],
  todayCount = 0,
  minBaselineDays = env.ANOMALY_MIN_BASELINE_DAYS || ANOMALY_DETECTOR_THRESHOLDS.MIN_BASELINE_DAYS,
  zThreshold = env.ANOMALY_Z_THRESHOLD || ANOMALY_DETECTOR_THRESHOLDS.Z_SCORE_THRESHOLD,
  minToday = ANOMALY_DETECTOR_THRESHOLDS.SUBMISSION_SPIKE_MIN_TODAY,
} = {}) {
  const evalRes = evaluateSpikeAgainstBaseline({
    baselineSeries: dailyCounts,
    todayValue: todayCount,
    minBaselineDays,
    minTodayCount: minToday,
    zThreshold,
  });
  if (!evalRes.triggered) return null;

  return {
    type: ANOMALY_TYPES.SUBMISSION_SPIKE,
    severity:
      evalRes.zScore >= zThreshold + 1.5 || todayCount >= evalRes.thresholdValue * 1.5
        ? ANOMALY_SEVERITIES.CRITICAL
        : ANOMALY_SEVERITIES.WARNING,
    metric: 'daily_donations',
    value: todayCount,
    baseline: evalRes.mean,
    threshold: evalRes.thresholdValue,
    subjectRef: null,
    subjectLabel: null,
    messageKey: 'admin:anomalies.messages.submission_spike',
    params: {
      value: todayCount,
      baseline: evalRes.mean,
      threshold: evalRes.thresholdValue,
      zScore: evalRes.zScore,
    },
  };
}

/** (b) Rejection-rate jump detector (auto-screening or pharmacist) */
export function detectRejectionRateJump({
  dailyRates = [],
  todayRejected = 0,
  todayDecided = 0,
  minBaselineDays = env.ANOMALY_MIN_BASELINE_DAYS || ANOMALY_DETECTOR_THRESHOLDS.MIN_BASELINE_DAYS,
  zThreshold = env.ANOMALY_Z_THRESHOLD || ANOMALY_DETECTOR_THRESHOLDS.Z_SCORE_THRESHOLD,
  minDecided = ANOMALY_DETECTOR_THRESHOLDS.REJECTION_MIN_DECIDED_TODAY,
  minRejected = ANOMALY_DETECTOR_THRESHOLDS.REJECTION_MIN_REJECTED_TODAY,
  minRateDelta = ANOMALY_DETECTOR_THRESHOLDS.REJECTION_MIN_RATE_DELTA,
} = {}) {
  if (todayDecided < minDecided || todayRejected < minRejected) return null;
  const todayRate = todayRejected / todayDecided;
  const cleanRates = (dailyRates || []).filter((r) => typeof r === 'number' && Number.isFinite(r));
  const stats = computeRobustStats(cleanRates);
  if (stats.n < minBaselineDays) return null;
  if (todayRate - stats.mean < minRateDelta) return null;

  const evalRes = evaluateSpikeAgainstBaseline({
    baselineSeries: cleanRates,
    todayValue: todayRate,
    minBaselineDays,
    minTodayCount: Math.max(0.25, stats.mean + minRateDelta),
    zThreshold,
    zeroVarMultiplier: 2,
    maxBaselineValue: 1,
  });
  if (!evalRes.triggered) return null;

  const valuePct = Math.round(todayRate * 1000) / 10;
  const baselinePct = Math.round(stats.mean * 1000) / 10;
  const thresholdPct = Math.round(Math.min(1, evalRes.thresholdValue) * 1000) / 10;

  return {
    type: ANOMALY_TYPES.REJECTION_RATE_JUMP,
    severity: todayRate >= 0.7 || evalRes.zScore >= zThreshold + 1.5 ? ANOMALY_SEVERITIES.CRITICAL : ANOMALY_SEVERITIES.WARNING,
    metric: 'rejection_rate_pct',
    value: valuePct,
    baseline: baselinePct,
    threshold: thresholdPct,
    subjectRef: null,
    subjectLabel: null,
    messageKey: 'admin:anomalies.messages.rejection_rate_jump',
    params: {
      value: valuePct,
      baseline: baselinePct,
      threshold: thresholdPct,
      rejected: todayRejected,
      decided: todayDecided,
      zScore: evalRes.zScore,
    },
  };
}

/** (c) Requirement spike per medicineKey */
export function detectRequirementSpike({
  perMedicineStats = [],
  minBaselineDays = env.ANOMALY_MIN_BASELINE_DAYS || ANOMALY_DETECTOR_THRESHOLDS.MIN_BASELINE_DAYS,
  zThreshold = env.ANOMALY_Z_THRESHOLD || ANOMALY_DETECTOR_THRESHOLDS.Z_SCORE_THRESHOLD,
  minToday = ANOMALY_DETECTOR_THRESHOLDS.REQUIREMENT_SPIKE_MIN_TODAY,
} = {}) {
  const alerts = [];
  for (const row of perMedicineStats || []) {
    const evalRes = evaluateSpikeAgainstBaseline({
      baselineSeries: row.dailyCounts,
      todayValue: row.todayCount,
      minBaselineDays,
      minTodayCount: minToday,
      zThreshold,
    });
    if (!evalRes.triggered) continue;

    alerts.push({
      type: ANOMALY_TYPES.REQUIREMENT_SPIKE,
      severity:
        row.todayCount >= Math.max(10, evalRes.thresholdValue * 1.5) || evalRes.zScore >= zThreshold + 1
          ? ANOMALY_SEVERITIES.WARNING
          : ANOMALY_SEVERITIES.INFO,
      metric: 'daily_requirements',
      value: row.todayCount,
      baseline: evalRes.mean,
      threshold: evalRes.thresholdValue,
      subjectRef: String(row.medicineKey),
      subjectLabel: row.displayLabel || row.medicineKey,
      messageKey: 'admin:anomalies.messages.requirement_spike',
      params: {
        medicine: row.displayLabel || row.medicineKey,
        value: row.todayCount,
        baseline: evalRes.mean,
        threshold: evalRes.thresholdValue,
        zScore: evalRes.zScore,
      },
    });
  }
  return alerts;
}

/** (d) Slow organization detector (30d median response hours > max(48h, 3x platform median) with >= 5 decided claims) */
export function detectSlowOrganizations({
  orgWindows = [],
  minDecided = ANOMALY_DETECTOR_THRESHOLDS.SLOW_ORG_MIN_DECIDED,
  minHours = ANOMALY_DETECTOR_THRESHOLDS.SLOW_ORG_MIN_HOURS,
  multiplier = ANOMALY_DETECTOR_THRESHOLDS.SLOW_ORG_PLATFORM_MULTIPLIER,
} = {}) {
  const qualified = (orgWindows || []).filter(
    (o) =>
      Number(o.decidedCount || 0) >= minDecided &&
      typeof o.medianResponseHours === 'number' &&
      Number.isFinite(o.medianResponseHours)
  );
  if (qualified.length === 0) return [];

  const platformMedian = round2(
    computeMedianValue(qualified.map((o) => Number(o.medianResponseHours)))
  );
  const threshold = round2(Math.max(minHours, platformMedian * multiplier));

  const alerts = [];
  for (const org of qualified) {
    const val = round2(org.medianResponseHours);
    if (val <= threshold) continue;
    alerts.push({
      type: ANOMALY_TYPES.SLOW_ORGANIZATION,
      severity: val >= threshold * 1.5 ? ANOMALY_SEVERITIES.CRITICAL : ANOMALY_SEVERITIES.WARNING,
      metric: 'median_response_hours',
      value: val,
      baseline: platformMedian,
      threshold,
      subjectRef: String(org.organizationId),
      subjectLabel: org.name || 'Organization',
      messageKey: 'admin:anomalies.messages.slow_organization',
      params: {
        organization: org.name || 'Organization',
        value: val,
        baseline: platformMedian,
        threshold,
        decidedCount: Number(org.decidedCount),
      },
    });
  }
  return alerts;
}

/** (e) Pharmacist verification queue backlog (> 48h oldest waiting OR >= 1 high-risk flagged item awaiting verification) */
export function detectQueueBacklog({
  pendingCount = 0,
  oldestWaitingHours = 0,
  flaggedWaitingCount = 0,
  backlogHoursThreshold = env.ANOMALY_QUEUE_BACKLOG_HOURS || ANOMALY_DETECTOR_THRESHOLDS.QUEUE_BACKLOG_HOURS,
  flaggedMinCount = ANOMALY_DETECTOR_THRESHOLDS.QUEUE_FLAGGED_MIN_DONATIONS,
} = {}) {
  const ageHit = pendingCount > 0 && oldestWaitingHours > backlogHoursThreshold;
  const flaggedHit = flaggedWaitingCount >= flaggedMinCount;
  if (!ageHit && !flaggedHit) return null;

  const roundedAge = round2(oldestWaitingHours);
  return {
    type: ANOMALY_TYPES.QUEUE_BACKLOG,
    severity:
      oldestWaitingHours > backlogHoursThreshold * 1.5 || flaggedWaitingCount >= 3
        ? ANOMALY_SEVERITIES.CRITICAL
        : ANOMALY_SEVERITIES.WARNING,
    metric: ageHit ? 'oldest_waiting_hours' : 'flagged_queue_items',
    value: ageHit ? roundedAge : flaggedWaitingCount,
    baseline: ageHit ? backlogHoursThreshold : 0,
    threshold: ageHit ? backlogHoursThreshold : flaggedMinCount,
    subjectRef: null,
    subjectLabel: null,
    messageKey: 'admin:anomalies.messages.queue_backlog',
    params: {
      pendingCount,
      oldestWaitingHours: roundedAge,
      flaggedWaitingCount,
      thresholdHours: backlogHoursThreshold,
    },
  };
}

/** (f) Handover overdue concentration (>= 3 scheduled transfers older than reminder days for one organization) */
export function detectHandoverOverdueConcentration({
  orgOverdueCounts = [],
  minOverdueCount = ANOMALY_DETECTOR_THRESHOLDS.HANDOVER_OVERDUE_MIN_COUNT,
  reminderDays = env.HANDOVER_REMINDER_DAYS || 3,
} = {}) {
  const alerts = [];
  for (const row of orgOverdueCounts || []) {
    const count = Number(row.overdueCount || 0);
    if (count < minOverdueCount) continue;
    alerts.push({
      type: ANOMALY_TYPES.HANDOVER_OVERDUE_CONCENTRATION,
      severity:
        count >= minOverdueCount * 2 ? ANOMALY_SEVERITIES.CRITICAL : ANOMALY_SEVERITIES.WARNING,
      metric: 'overdue_handovers',
      value: count,
      baseline: 0,
      threshold: minOverdueCount,
      subjectRef: String(row.organizationId),
      subjectLabel: row.name || 'Organization',
      messageKey: 'admin:anomalies.messages.handover_overdue_concentration',
      params: {
        organization: row.name || 'Organization',
        value: count,
        reminderDays,
        threshold: minOverdueCount,
      },
    });
  }
  return alerts;
}

/** (g) Failed-login spike detector (AuditLog LOGIN_FAILED counts only, zero PII) */
export function detectFailedLoginSpike({
  dailyCounts = [],
  todayCount = 0,
  minBaselineDays = env.ANOMALY_MIN_BASELINE_DAYS || ANOMALY_DETECTOR_THRESHOLDS.MIN_BASELINE_DAYS,
  zThreshold = env.ANOMALY_Z_THRESHOLD || ANOMALY_DETECTOR_THRESHOLDS.Z_SCORE_THRESHOLD,
  minToday = ANOMALY_DETECTOR_THRESHOLDS.FAILED_LOGIN_MIN_TODAY,
} = {}) {
  const evalRes = evaluateSpikeAgainstBaseline({
    baselineSeries: dailyCounts,
    todayValue: todayCount,
    minBaselineDays,
    minTodayCount: minToday,
    zThreshold,
  });
  if (!evalRes.triggered) return null;

  return {
    type: ANOMALY_TYPES.FAILED_LOGIN_SPIKE,
    severity:
      evalRes.zScore >= zThreshold + 2 || todayCount >= evalRes.thresholdValue * 2
        ? ANOMALY_SEVERITIES.CRITICAL
        : ANOMALY_SEVERITIES.WARNING,
    metric: 'failed_logins',
    value: todayCount,
    baseline: evalRes.mean,
    threshold: evalRes.thresholdValue,
    subjectRef: null,
    subjectLabel: null,
    messageKey: 'admin:anomalies.messages.failed_login_spike',
    params: {
      value: todayCount,
      baseline: evalRes.mean,
      threshold: evalRes.thresholdValue,
      zScore: evalRes.zScore,
    },
  };
}

function buildDayKeyListIST(endDayDt, count) {
  const keys = [];
  for (let i = count; i >= 1; i--) {
    keys.push(endDayDt.minus({ days: i }).toISODate());
  }
  return keys;
}

/**
 * Computes baseline health (how many trailing days of platform data exist up to minRequiredDays).
 */
export async function getAnomalyBaselineHealth({
  now = new Date(),
  minBaselineDays = env.ANOMALY_MIN_BASELINE_DAYS || ANOMALY_DETECTOR_THRESHOLDS.MIN_BASELINE_DAYS,
} = {}) {
  const todayDt = nowIST(now).startOf('day');
  const [firstDon, firstAudit, firstReq] = await Promise.all([
    Donation.findOne({ status: { $ne: DONATION_STATUS.DRAFT } })
      .sort({ createdAt: 1 })
      .select('createdAt')
      .lean(),
    AuditLog.findOne().sort({ createdAt: 1 }).select('createdAt').lean(),
    Request.findOne().sort({ createdAt: 1 }).select('createdAt').lean(),
  ]);

  const earliestDates = [firstDon?.createdAt, firstAudit?.createdAt, firstReq?.createdAt]
    .filter(Boolean)
    .map((d) => new Date(d).getTime());

  if (earliestDates.length === 0) {
    return {
      collectedDays: 0,
      requiredDays: minBaselineDays,
      ready: false,
    };
  }

  const earliestDt = nowIST(new Date(Math.min(...earliestDates))).startOf('day');
  const diffDays = Math.max(0, Math.floor(todayDt.diff(earliestDt, 'days').days));
  const collectedDays = Math.min(minBaselineDays, diffDays);

  return {
    collectedDays,
    requiredDays: minBaselineDays,
    ready: collectedDays >= minBaselineDays,
  };
}

/**
 * Aggregates real platform metrics and evaluates all 7 anomaly detectors,
 * then idempotently upserts new/ongoing anomalies (`dedupKey`), auto-resolves
 * cleared anomalies, and sends at most ONE grouped notification per admin for new warning/critical alerts.
 * Strictly flag-only: never modifies users, organizations, donations, or claims.
 */
export async function processHourlyAnomalyAlerts({
  now = new Date(),
  dryRun = false,
} = {}) {
  if (!env.FEATURE_ANOMALY_ALERTS) {
    return {
      skipped: true,
      scannedDetectors: 0,
      triggeredCount: 0,
      createdCount: 0,
      autoResolvedCount: 0,
      notificationsCreated: 0,
    };
  }

  const baselineDays = env.ANOMALY_BASELINE_DAYS || ANOMALY_DETECTOR_THRESHOLDS.BASELINE_DAYS;
  const minBaselineDays =
    env.ANOMALY_MIN_BASELINE_DAYS || ANOMALY_DETECTOR_THRESHOLDS.MIN_BASELINE_DAYS;
  const zThreshold = env.ANOMALY_Z_THRESHOLD || ANOMALY_DETECTOR_THRESHOLDS.Z_SCORE_THRESHOLD;
  const backlogHoursThreshold =
    env.ANOMALY_QUEUE_BACKLOG_HOURS || ANOMALY_DETECTOR_THRESHOLDS.QUEUE_BACKLOG_HOURS;

  const todayDt = nowIST(now).startOf('day');
  const todayStart = todayDt.toJSDate();
  const todayDayKey = todayDt.toISODate();
  const baselineStart = todayDt.minus({ days: baselineDays }).toJSDate();
  const org30dStart = new Date(
    now.getTime() - ANOMALY_DETECTOR_THRESHOLDS.SLOW_ORG_WINDOW_DAYS * 86400000
  );
  const overdueCutoff = new Date(
    now.getTime() - (env.HANDOVER_REMINDER_DAYS || 3) * 86400000
  );

  const baselineHealth = await getAnomalyBaselineHealth({ now, minBaselineDays });
  const dayKeys = buildDayKeyListIST(todayDt, baselineDays);
  const effectiveDayKeys = dayKeys.slice(Math.max(0, baselineDays - baselineHealth.collectedDays));

  const [
    donDailyAgg,
    medOutcomeAgg,
    reqDailyAgg,
    orgClaimDocs,
    waitingDonations,
    overdueTransferAgg,
    failedLoginAgg,
  ] = await Promise.all([
    Donation.aggregate([
      {
        $match: {
          status: { $ne: DONATION_STATUS.DRAFT },
          createdAt: { $gte: baselineStart, $lte: now },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          count: { $sum: 1 },
        },
      },
    ]),
    Medicine.aggregate([
      {
        $match: {
          createdAt: { $gte: baselineStart, $lte: now },
          $or: [
            { status: MEDICINE_STATUS.REJECTED },
            { status: MEDICINE_STATUS.APPROVED },
            { 'screening.status': 'rejected' },
          ],
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          rejected: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $eq: ['$status', MEDICINE_STATUS.REJECTED] },
                    { $eq: ['$screening.status', 'rejected'] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          decided: { $sum: 1 },
        },
      },
    ]),
    Request.aggregate([
      {
        $match: {
          createdAt: { $gte: baselineStart, $lte: now },
          medicineKey: { $exists: true, $ne: null },
        },
      },
      {
        $group: {
          _id: {
            day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
            key: '$medicineKey',
          },
          count: { $sum: 1 },
          sampleName: { $first: '$medicineName' },
        },
      },
    ]),
    Claim.find({
      initiatedBy: CLAIM_INITIATOR.DONOR,
      createdAt: { $gte: org30dStart, $lte: now },
      status: {
        $in: [
          CLAIM_STATUS.ACCEPTED,
          CLAIM_STATUS.COMPLETED,
          CLAIM_STATUS.DECLINED,
          CLAIM_STATUS.EXPIRED,
        ],
      },
    })
      .select('organizationId status createdAt respondedAt updatedAt')
      .lean(),
    Donation.find({
      status: {
        $in: [DONATION_STATUS.SUBMITTED, DONATION_STATUS.UNDER_VERIFICATION],
      },
    })
      .select('_id submittedAt createdAt riskAssessment.level')
      .lean(),
    Transfer.aggregate([
      {
        $match: {
          status: TRANSFER_STATUS.SCHEDULED,
          createdAt: { $lte: overdueCutoff },
        },
      },
      {
        $group: {
          _id: '$organizationId',
          overdueCount: { $sum: 1 },
        },
      },
      {
        $match: { overdueCount: { $gte: ANOMALY_DETECTOR_THRESHOLDS.HANDOVER_OVERDUE_MIN_COUNT } },
      },
    ]),
    AuditLog.aggregate([
      {
        $match: {
          action: AUDIT_ACTIONS.LOGIN_FAILED,
          createdAt: { $gte: baselineStart, $lte: now },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const candidates = [];

  // (a) Submission spike
  const donDayMap = new Map(donDailyAgg.map((r) => [r._id, r.count]));
  const subAlert = detectSubmissionSpike({
    dailyCounts: effectiveDayKeys.map((k) => donDayMap.get(k) || 0),
    todayCount: donDayMap.get(todayDayKey) || 0,
    minBaselineDays,
    zThreshold,
  });
  if (subAlert) candidates.push(subAlert);

  // (b) Rejection-rate jump (also incorporate today Verification rejections accurately if created today)
  const medRateMap = new Map(medOutcomeAgg.map((r) => [r._id, r]));
  const todayVerif = medRateMap.get(todayDayKey) || { rejected: 0, decided: 0 };
  const pastRateSeries = effectiveDayKeys.map((k) => {
    const row = medRateMap.get(k);
    if (!row || !row.decided) return 0;
    return row.rejected / row.decided;
  });
  const rejAlert = detectRejectionRateJump({
    dailyRates: pastRateSeries,
    todayRejected: todayVerif.rejected,
    todayDecided: todayVerif.decided,
    minBaselineDays,
    zThreshold,
  });
  if (rejAlert) candidates.push(rejAlert);

  // (c) Requirement spike per medicineKey
  const reqByKey = new Map();
  for (const row of reqDailyAgg) {
    const k = row._id?.key;
    const d = row._id?.day;
    if (!k || !d) continue;
    if (!reqByKey.has(k)) reqByKey.set(k, { displayLabel: row.sampleName || k, byDay: new Map() });
    reqByKey.get(k).byDay.set(d, row.count);
  }
  const perMedicineStats = Array.from(reqByKey.entries()).map(([medicineKey, info]) => ({
    medicineKey,
    displayLabel: info.displayLabel,
    dailyCounts: effectiveDayKeys.map((day) => info.byDay.get(day) || 0),
    todayCount: info.byDay.get(todayDayKey) || 0,
  }));
  candidates.push(...detectRequirementSpike({ perMedicineStats, minBaselineDays, zThreshold }));

  // (d) Slow organizations (30d)
  const claimsByOrg = new Map();
  for (const c of orgClaimDocs) {
    const orgId = String(c.organizationId);
    if (!claimsByOrg.has(orgId)) claimsByOrg.set(orgId, []);
    claimsByOrg.get(orgId).push(c);
  }
  const slowOrgIds = Array.from(claimsByOrg.keys());
  const slowOrgDocs =
    slowOrgIds.length > 0
      ? await Organization.find({ _id: { $in: slowOrgIds }, verificationStatus: ORG_STATUS.VERIFIED })
          .select('_id name')
          .lean()
      : [];
  const orgNameMap = new Map(slowOrgDocs.map((o) => [String(o._id), o.name]));
  const orgWindows = [];
  for (const [orgId, list] of claimsByOrg.entries()) {
    if (!orgNameMap.has(orgId)) continue;
    const hrsList = list
      .map((c) => {
        const end = c.respondedAt || (c.status === CLAIM_STATUS.EXPIRED ? c.updatedAt : null);
        if (!end) return null;
        return Math.max(0, (new Date(end).getTime() - new Date(c.createdAt).getTime()) / 3600000);
      })
      .filter((h) => h !== null);
    orgWindows.push({
      organizationId: orgId,
      name: orgNameMap.get(orgId),
      decidedCount: list.length,
      medianResponseHours: hrsList.length > 0 ? computeMedianValue(hrsList) : null,
    });
  }
  candidates.push(...detectSlowOrganizations({ orgWindows }));

  // (e) Queue backlog & flagged donations awaiting verification
  let oldestWaitingHours = 0;
  let flaggedWaitingCount = 0;
  for (const d of waitingDonations) {
    const ref = d.submittedAt || d.createdAt;
    if (ref) {
      const hrs = Math.max(0, (now.getTime() - new Date(ref).getTime()) / 3600000);
      if (hrs > oldestWaitingHours) oldestWaitingHours = hrs;
    }
    if (d.riskAssessment?.level === 'high') {
      flaggedWaitingCount++;
    }
  }
  const backlogAlert = detectQueueBacklog({
    pendingCount: waitingDonations.length,
    oldestWaitingHours,
    flaggedWaitingCount,
    backlogHoursThreshold,
  });
  if (backlogAlert) candidates.push(backlogAlert);

  // (f) Handover overdue concentration
  if (overdueTransferAgg.length > 0) {
    const odOrgs = await Organization.find({
      _id: { $in: overdueTransferAgg.map((r) => r._id) },
    })
      .select('_id name')
      .lean();
    const odNameMap = new Map(odOrgs.map((o) => [String(o._id), o.name]));
    candidates.push(
      ...detectHandoverOverdueConcentration({
        orgOverdueCounts: overdueTransferAgg.map((r) => ({
          organizationId: String(r._id),
          name: odNameMap.get(String(r._id)) || 'Organization',
          overdueCount: r.overdueCount,
        })),
      })
    );
  }

  // (g) Failed-login spike
  const loginDayMap = new Map(failedLoginAgg.map((r) => [r._id, r.count]));
  const loginAlert = detectFailedLoginSpike({
    dailyCounts: effectiveDayKeys.map((k) => loginDayMap.get(k) || 0),
    todayCount: loginDayMap.get(todayDayKey) || 0,
    minBaselineDays,
    zThreshold,
  });
  if (loginAlert) candidates.push(loginAlert);

  if (dryRun) {
    return {
      skipped: false,
      dryRun: true,
      scannedDetectors: 7,
      triggeredCount: candidates.length,
      createdCount: 0,
      autoResolvedCount: 0,
      notificationsCreated: 0,
      baselineHealth,
    };
  }

  // Auto-resolve currently OPEN/ACKNOWLEDGED alerts whose (type, subjectRef) returned to normal
  const activeKeySet = new Set(
    candidates.map((c) => `${c.type}:${c.subjectRef || 'platform'}`)
  );
  const openOrAcked = await AnomalyAlert.find({
    status: { $in: [ANOMALY_STATUSES.OPEN, ANOMALY_STATUSES.ACKNOWLEDGED] },
  });

  let autoResolvedCount = 0;
  for (const existing of openOrAcked) {
    const sig = `${existing.type}:${existing.subjectRef || 'platform'}`;
    if (!activeKeySet.has(sig)) {
      existing.status = ANOMALY_STATUSES.AUTO_RESOLVED;
      existing.resolvedAt = now;
      existing.history.push({
        status: ANOMALY_STATUSES.AUTO_RESOLVED,
        by: null,
        note: 'Metric returned within normal baseline range.',
        at: now,
      });
      await existing.save();
      autoResolvedCount++;
    }
  }

  // Dedup & Upsert per (type, subject, IST day)
  let createdCount = 0;
  const newlyCreatedNotifiable = [];

  for (const c of candidates) {
    const dedupKey = `${c.type}:${c.subjectRef || 'platform'}:${todayDayKey}`;
    const existing = await AnomalyAlert.findOne({ dedupKey });

    if (existing) {
      // Update latest readings cleanly; preserve RESOLVED / ACKNOWLEDGED workflow states
      existing.lastSeenAt = now;
      existing.value = c.value;
      existing.baseline = c.baseline;
      existing.threshold = c.threshold;
      existing.severity = c.severity;
      existing.params = c.params;
      await existing.save();
    } else {
      const alertCode = await generateAnomalyAlertCode();
      const created = await AnomalyAlert.create({
        alertCode,
        dedupKey,
        type: c.type,
        severity: c.severity,
        metric: c.metric,
        value: c.value,
        baseline: c.baseline,
        threshold: c.threshold,
        subjectRef: c.subjectRef,
        subjectLabel: c.subjectLabel,
        messageKey: c.messageKey,
        params: c.params,
        status: ANOMALY_STATUSES.OPEN,
        firstSeenAt: now,
        lastSeenAt: now,
        history: [
          {
            status: ANOMALY_STATUSES.OPEN,
            by: null,
            note: 'Detected during scheduled anomaly scan.',
            at: now,
          },
        ],
      });
      createdCount++;
      if (
        created.severity === ANOMALY_SEVERITIES.WARNING ||
        created.severity === ANOMALY_SEVERITIES.CRITICAL
      ) {
        newlyCreatedNotifiable.push(created);
      }
    }
  }

  let notificationsCreated = 0;
  if (newlyCreatedNotifiable.length > 0) {
    const admins = await User.find({ role: ROLES.ADMIN, accountStatus: 'active' })
      .select('_id')
      .lean();
    const previewCodes = newlyCreatedNotifiable
      .slice(0, 5)
      .map((a) => a.alertCode)
      .join(', ');

    for (const admin of admins) {
      await notify(admin._id, {
        type: NOTIFICATION_TYPES.ANOMALY_ALERT,
        i18nKey: 'notifications.adminAnomalyGrouped',
        params: {
          count: newlyCreatedNotifiable.length,
          codes: previewCodes,
        },
        title: 'Operational Anomaly Alert',
        message: `${newlyCreatedNotifiable.length} new anomaly alert(s) (${previewCodes}) detected for admin review.`,
        link: '/admin/anomalies',
      });
      notificationsCreated++;
    }
  }

  return {
    skipped: false,
    dryRun: false,
    scannedDetectors: 7,
    triggeredCount: candidates.length,
    createdCount,
    autoResolvedCount,
    notificationsCreated,
    baselineHealth,
  };
}

/**
 * Queries admin anomaly alerts with summary counts, baseline health, and filters.
 * Strips internal-only user IDs / PII cleanly.
 */
export async function listAnomalyAlerts({
  type = null,
  severity = null,
  status = null,
  page = 1,
  limit = 20,
  now = new Date(),
} = {}) {
  const filter = {};
  if (type) filter.type = type;
  if (severity) filter.severity = severity;
  if (status) filter.status = status;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [alerts, total, summaryAgg, baselineHealth] = await Promise.all([
    AnomalyAlert.find(filter)
      .sort({ status: 1, severity: 1, lastSeenAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .select(
        'alertCode type severity metric value baseline threshold subjectRef subjectLabel messageKey params status firstSeenAt lastSeenAt resolvedAt note history'
      )
      .lean(),
    AnomalyAlert.countDocuments(filter),
    AnomalyAlert.aggregate([
      {
        $group: {
          _id: { status: '$status', severity: '$severity' },
          count: { $sum: 1 },
        },
      },
    ]),
    getAnomalyBaselineHealth({ now }),
  ]);

  const summary = {
    open: 0,
    acknowledged: 0,
    resolved: 0,
    autoResolved: 0,
    criticalOpen: 0,
    warningOpen: 0,
  };
  for (const row of summaryAgg) {
    const st = row._id?.status;
    const sev = row._id?.severity;
    const cnt = Number(row.count || 0);
    if (st === ANOMALY_STATUSES.OPEN) {
      summary.open += cnt;
      if (sev === ANOMALY_SEVERITIES.CRITICAL) summary.criticalOpen += cnt;
      if (sev === ANOMALY_SEVERITIES.WARNING) summary.warningOpen += cnt;
    } else if (st === ANOMALY_STATUSES.ACKNOWLEDGED) {
      summary.acknowledged += cnt;
    } else if (st === ANOMALY_STATUSES.RESOLVED) {
      summary.resolved += cnt;
    } else if (st === ANOMALY_STATUSES.AUTO_RESOLVED) {
      summary.autoResolved += cnt;
    }
  }

  return {
    alerts,
    summary,
    baselineHealth,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
    disclaimer: 'AI assists, human decides.',
  };
}

/**
 * Transitions an AnomalyAlert to 'acknowledged' or 'resolved' with admin note and AuditLog.
 */
export async function updateAnomalyAlertStatus(
  id,
  { action, note = '', adminUser, req = null }
) {
  const alert = await AnomalyAlert.findById(id);
  if (!alert) return null;

  const now = new Date();
  const nextStatus =
    action === 'acknowledge' ? ANOMALY_STATUSES.ACKNOWLEDGED : ANOMALY_STATUSES.RESOLVED;

  alert.status = nextStatus;
  if (nextStatus === ANOMALY_STATUSES.ACKNOWLEDGED) {
    alert.acknowledgedBy = adminUser._id;
  } else {
    alert.resolvedAt = now;
  }
  if (note && note.trim()) {
    alert.note = note.trim().slice(0, 300);
  }
  alert.history.push({
    status: nextStatus,
    by: adminUser._id,
    note: (note || '').trim().slice(0, 300),
    at: now,
  });
  await alert.save();

  await recordAuditLog({
    userId: adminUser._id,
    action:
      nextStatus === ANOMALY_STATUSES.ACKNOWLEDGED
        ? AUDIT_ACTIONS.ANOMALY_ALERT_ACKNOWLEDGED
        : AUDIT_ACTIONS.ANOMALY_ALERT_RESOLVED,
    req,
    meta: {
      alertCode: alert.alertCode,
      type: alert.type,
      status: nextStatus,
    },
  });

  return alert;
}

export default {
  computeMedianValue,
  computeRobustStats,
  evaluateSpikeAgainstBaseline,
  detectSubmissionSpike,
  detectRejectionRateJump,
  detectRequirementSpike,
  detectSlowOrganizations,
  detectQueueBacklog,
  detectHandoverOverdueConcentration,
  detectFailedLoginSpike,
  getAnomalyBaselineHealth,
  processHourlyAnomalyAlerts,
  listAnomalyAlerts,
  updateAnomalyAlertStatus,
};
