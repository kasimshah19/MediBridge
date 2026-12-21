import env from '../config/env.js';
import {
  DONATION_STATUS,
  VERIFICATION_SLA_STATES,
} from '../config/constants.js';
import { nowIST } from '../utils/dates.js';

const HOUR_MS = 60 * 60 * 1000;

const roundOneDecimal = (val) => Math.round(val * 10) / 10;

export const resolveSlaConfig = (overrides = {}) => {
  const slaHours = Number(overrides.slaHours ?? env.VERIFICATION_SLA_HOURS ?? 24);
  const rawDueSoon = Number(overrides.dueSoonHours ?? env.VERIFICATION_DUE_SOON_HOURS ?? 4);
  const dueSoonHours = Math.min(Math.max(0, rawDueSoon), slaHours);
  return { slaHours, dueSoonHours };
};

/**
 * Pure pause accounting over donation.slaPauseLog + slaPausedMs.
 */
export const computePauseAccounting = (donation = {}, now = new Date()) => {
  const nowMs = new Date(now).getTime();
  const pauseLog = Array.isArray(donation.slaPauseLog) ? donation.slaPauseLog : [];

  let closedPausedMs = 0;
  let openPausedMs = 0;
  let isPausedOpen = false;
  let openPausedAt = null;

  for (const entry of pauseLog) {
    if (!entry?.pausedAt) continue;
    const pausedMs = new Date(entry.pausedAt).getTime();
    if (!Number.isFinite(pausedMs)) continue;

    if (entry.resumedAt) {
      const resumedMs = new Date(entry.resumedAt).getTime();
      if (Number.isFinite(resumedMs) && resumedMs > pausedMs) {
        closedPausedMs += resumedMs - pausedMs;
      }
    } else {
      isPausedOpen = true;
      openPausedAt = new Date(pausedMs);
      if (nowMs > pausedMs) {
        openPausedMs += nowMs - pausedMs;
      }
    }
  }

  const storedClosedMs = Number(donation.slaPausedMs || 0);
  const effectiveClosedMs = Math.max(closedPausedMs, Number.isFinite(storedClosedMs) ? storedClosedMs : 0);

  return {
    closedPausedMs: effectiveClosedMs,
    openPausedMs,
    totalPausedMs: effectiveClosedMs + openPausedMs,
    isPausedOpen,
    pausedAt: openPausedAt,
  };
};

/**
 * Initializes SLA fields when a donation enters UNDER_VERIFICATION.
 */
export const initSlaForDonation = (donation, now = new Date(), config = {}) => {
  const { slaHours } = resolveSlaConfig(config);
  const baseDate = donation.submittedAt ? new Date(donation.submittedAt) : new Date(now);
  donation.slaPausedMs = 0;
  donation.slaPauseLog = [];
  donation.slaDeadline = new Date(baseDate.getTime() + slaHours * HOUR_MS);
  donation.slaEscalations = {
    dueSoonNotifiedAt: null,
    overdueNotifiedAt: null,
  };
  return donation;
};

/**
 * Idempotently pauses the SLA clock when a pharmacist requests clarification.
 */
export const pauseSlaForDonation = (
  donation,
  now = new Date(),
  reason = 'more_info_requested'
) => {
  donation.slaPauseLog = Array.isArray(donation.slaPauseLog) ? donation.slaPauseLog : [];
  const alreadyOpen = donation.slaPauseLog.some((entry) => entry && !entry.resumedAt);
  if (!alreadyOpen) {
    donation.slaPauseLog.push({
      pausedAt: new Date(now),
      resumedAt: null,
      reason,
    });
  }
  donation.slaDeadline = null;
  return donation;
};

/**
 * Resumes the SLA clock when donor submits clarification and updates slaDeadline.
 */
export const resumeSlaForDonation = (donation, now = new Date(), config = {}) => {
  const { slaHours } = resolveSlaConfig(config);
  const nowDate = new Date(now);
  const nowMs = nowDate.getTime();
  donation.slaPauseLog = Array.isArray(donation.slaPauseLog) ? donation.slaPauseLog : [];

  let addedClosedMs = 0;
  for (const entry of donation.slaPauseLog) {
    if (entry && entry.pausedAt && !entry.resumedAt) {
      entry.resumedAt = nowDate;
      const pausedMs = new Date(entry.pausedAt).getTime();
      if (Number.isFinite(pausedMs) && nowMs > pausedMs) {
        addedClosedMs += nowMs - pausedMs;
      }
    }
  }

  const accounting = computePauseAccounting(donation, nowDate);
  donation.slaPausedMs = Math.max(accounting.closedPausedMs, Number(donation.slaPausedMs || 0) + addedClosedMs);

  const submittedAt = donation.submittedAt || donation.createdAt || nowDate;
  const submittedMs = new Date(submittedAt).getTime();
  donation.slaDeadline = new Date(submittedMs + slaHours * HOUR_MS + donation.slaPausedMs);
  return donation;
};

const ACTIVE_QUEUE_STATUSES = new Set([
  DONATION_STATUS.UNDER_VERIFICATION,
  DONATION_STATUS.MORE_INFO_REQUIRED,
  DONATION_STATUS.SUBMITTED,
]);

/**
 * Computes authoritative server-side SLA state for a donation using Asia/Kolkata helpers.
 * Overdue/due-soon never auto-approves, auto-rejects, or changes status.
 */
export const getVerificationSla = (donation = {}, now = new Date(), config = {}) => {
  const { slaHours, dueSoonHours } = resolveSlaConfig(config);
  const nowDt = new Date(now);
  const nowMs = nowDt.getTime();

  const submittedAt = donation.submittedAt || donation.createdAt || nowDt;
  const submittedMs = new Date(submittedAt).getTime();
  const accounting = computePauseAccounting(donation, nowDt);

  const isMoreInfoStatus = donation.status === DONATION_STATUS.MORE_INFO_REQUIRED;
  const isActiveStatus = ACTIVE_QUEUE_STATUSES.has(donation.status);

  if (!isActiveStatus && donation.status) {
    const activeWaitingMs = Math.max(0, nowMs - submittedMs - accounting.totalPausedMs);
    const computedDeadline = donation.slaDeadline
      ? new Date(donation.slaDeadline)
      : new Date(submittedMs + slaHours * HOUR_MS + accounting.closedPausedMs);
    return {
      state: VERIFICATION_SLA_STATES.RESOLVED,
      targetHours: slaHours,
      dueSoonHours,
      paused: false,
      pausedAt: null,
      pausedHours: roundOneDecimal(accounting.totalPausedMs / HOUR_MS),
      activeWaitingHours: roundOneDecimal(activeWaitingMs / HOUR_MS),
      deadlineAt: computedDeadline,
      deadlineIST: nowIST(computedDeadline).toISO(),
      hoursRemaining: 0,
      overdueByHours: 0,
    };
  }

  if (isMoreInfoStatus || accounting.isPausedOpen) {
    const pauseAnchorMs = accounting.pausedAt ? accounting.pausedAt.getTime() : nowMs;
    const elapsedBeforePauseMs = Math.max(0, pauseAnchorMs - submittedMs - accounting.closedPausedMs);
    const remainingBudgetMs = Math.max(0, slaHours * HOUR_MS - elapsedBeforePauseMs);

    return {
      state: VERIFICATION_SLA_STATES.PAUSED,
      targetHours: slaHours,
      dueSoonHours,
      paused: true,
      pausedAt: accounting.pausedAt,
      pausedHours: roundOneDecimal(accounting.totalPausedMs / HOUR_MS),
      activeWaitingHours: roundOneDecimal(elapsedBeforePauseMs / HOUR_MS),
      deadlineAt: null,
      deadlineIST: null,
      hoursRemaining: roundOneDecimal(remainingBudgetMs / HOUR_MS),
      overdueByHours: 0,
    };
  }

  const deadlineDate = donation.slaDeadline
    ? new Date(donation.slaDeadline)
    : new Date(submittedMs + slaHours * HOUR_MS + accounting.closedPausedMs);
  const deadlineMs = deadlineDate.getTime();
  const activeWaitingMs = Math.max(0, nowMs - submittedMs - accounting.totalPausedMs);
  const remainingMs = deadlineMs - nowMs;

  let state = VERIFICATION_SLA_STATES.ON_TRACK;
  if (remainingMs <= 0) {
    state = VERIFICATION_SLA_STATES.OVERDUE;
  } else if (remainingMs <= dueSoonHours * HOUR_MS) {
    state = VERIFICATION_SLA_STATES.DUE_SOON;
  }

  return {
    state,
    targetHours: slaHours,
    dueSoonHours,
    paused: false,
    pausedAt: null,
    pausedHours: roundOneDecimal(accounting.totalPausedMs / HOUR_MS),
    activeWaitingHours: roundOneDecimal(activeWaitingMs / HOUR_MS),
    deadlineAt: deadlineDate,
    deadlineIST: nowIST(deadlineDate).toISO(),
    hoursRemaining: roundOneDecimal(remainingMs / HOUR_MS),
    overdueByHours: remainingMs < 0 ? roundOneDecimal(Math.abs(remainingMs) / HOUR_MS) : 0,
  };
};

/**
 * Checks whether a historical verification decision completed within SLA target hours
 * (accounting for donor clarification pauses).
 */
export const isWithinSla = (donation = {}, decidedAt, config = {}) => {
  const { slaHours } = resolveSlaConfig(config);
  const decidedDate = decidedAt ? new Date(decidedAt) : new Date();
  const submittedAt = donation.submittedAt || donation.createdAt;
  if (!submittedAt) {
    return { withinSla: null, activeHours: null };
  }
  const accounting = computePauseAccounting(donation, decidedDate);
  const activeMs = Math.max(
    0,
    decidedDate.getTime() - new Date(submittedAt).getTime() - accounting.totalPausedMs
  );
  const activeHours = roundOneDecimal(activeMs / HOUR_MS);
  return {
    withinSla: activeMs <= slaHours * HOUR_MS,
    activeHours,
  };
};

export default {
  resolveSlaConfig,
  computePauseAccounting,
  initSlaForDonation,
  pauseSlaForDonation,
  resumeSlaForDonation,
  getVerificationSla,
  isWithinSla,
};
