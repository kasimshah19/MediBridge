import {
  initSlaForDonation,
  pauseSlaForDonation,
  resumeSlaForDonation,
  getVerificationSla,
  isWithinSla,
} from '../src/services/verificationSla.service.js';
import { DONATION_STATUS, VERIFICATION_SLA_STATES } from '../src/config/constants.js';

describe('verificationSla.service unit tests', () => {
  const cfg = { slaHours: 24, dueSoonHours: 4 };
  const HOUR_MS = 60 * 60 * 1000;

  test('computes on_track, due_soon, and overdue boundaries with +05:30 deadlineIST', () => {
    const submittedAt = new Date('2026-06-01T06:00:00.000Z');
    const don = initSlaForDonation(
      { status: DONATION_STATUS.UNDER_VERIFICATION, submittedAt },
      submittedAt,
      cfg
    );

    // 10h elapsed -> 14h left -> on_track
    const at10h = new Date(submittedAt.getTime() + 10 * HOUR_MS);
    const s1 = getVerificationSla(don, at10h, cfg);
    expect(s1.state).toBe(VERIFICATION_SLA_STATES.ON_TRACK);
    expect(s1.hoursRemaining).toBe(14);
    expect(s1.overdueByHours).toBe(0);
    expect(s1.deadlineIST).toContain('+05:30');

    // 20h elapsed -> 4h left -> due_soon (<= dueSoonHours=4)
    const at20h = new Date(submittedAt.getTime() + 20 * HOUR_MS);
    const s2 = getVerificationSla(don, at20h, cfg);
    expect(s2.state).toBe(VERIFICATION_SLA_STATES.DUE_SOON);
    expect(s2.hoursRemaining).toBe(4);

    // 26.5h elapsed -> 2.5h overdue -> overdue
    const at26_5h = new Date(submittedAt.getTime() + 26.5 * HOUR_MS);
    const s3 = getVerificationSla(don, at26_5h, cfg);
    expect(s3.state).toBe(VERIFICATION_SLA_STATES.OVERDUE);
    expect(s3.overdueByHours).toBe(2.5);
    expect(s3.hoursRemaining).toBe(-2.5);
  });

  test('pauses clock on MORE_INFO_REQUESTED and shifts deadline on donor resume', () => {
    const submittedAt = new Date('2026-06-01T00:00:00.000Z');
    const don = initSlaForDonation(
      { status: DONATION_STATUS.UNDER_VERIFICATION, submittedAt },
      submittedAt,
      cfg
    );

    // At +6h pharmacist requests info -> pauses SLA
    const pausedAt = new Date(submittedAt.getTime() + 6 * HOUR_MS);
    don.status = DONATION_STATUS.MORE_INFO_REQUIRED;
    pauseSlaForDonation(don, pausedAt, 'more_info_requested');

    // Check 48h later while STILL awaiting donor -> stays paused, does NOT become overdue!
    const wayLater = new Date(submittedAt.getTime() + 48 * HOUR_MS);
    const pausedState = getVerificationSla(don, wayLater, cfg);
    expect(pausedState.state).toBe(VERIFICATION_SLA_STATES.PAUSED);
    expect(pausedState.paused).toBe(true);
    expect(pausedState.activeWaitingHours).toBe(6);
    expect(pausedState.hoursRemaining).toBe(18);
    expect(pausedState.overdueByHours).toBe(0);

    // Donor responds at +30h (paused for 24h) -> deadline shifts by +24h to submittedAt + 48h
    const resumedAt = new Date(submittedAt.getTime() + 30 * HOUR_MS);
    don.status = DONATION_STATUS.UNDER_VERIFICATION;
    resumeSlaForDonation(don, resumedAt, cfg);
    expect(don.slaPausedMs).toBe(24 * HOUR_MS);
    expect(don.slaDeadline.getTime()).toBe(submittedAt.getTime() + 48 * HOUR_MS);

    const afterResume = getVerificationSla(don, new Date(resumedAt.getTime() + 2 * HOUR_MS), cfg);
    expect(afterResume.state).toBe(VERIFICATION_SLA_STATES.ON_TRACK);
    expect(afterResume.activeWaitingHours).toBe(8);
    expect(afterResume.hoursRemaining).toBe(16);
  });

  test('computes resolved state for completed/approved donations and isWithinSla accounts for pauses', () => {
    const submittedAt = new Date('2026-06-01T00:00:00.000Z');
    const don = initSlaForDonation(
      { status: DONATION_STATUS.UNDER_VERIFICATION, submittedAt },
      submittedAt,
      cfg
    );
    pauseSlaForDonation(don, new Date(submittedAt.getTime() + 4 * HOUR_MS));
    resumeSlaForDonation(don, new Date(submittedAt.getTime() + 24 * HOUR_MS), cfg); // paused 20h

    don.status = DONATION_STATUS.APPROVED;
    const decidedAt = new Date(submittedAt.getTime() + 38 * HOUR_MS); // 18h active waiting
    const res = getVerificationSla(don, decidedAt, cfg);
    expect(res.state).toBe(VERIFICATION_SLA_STATES.RESOLVED);

    const check = isWithinSla(don, decidedAt, cfg);
    expect(check.withinSla).toBe(true);
    expect(check.activeHours).toBe(18);
  });

  test('accepts pure { submittedAt, pausedMs, slaHours, now } input and exposes minute fields', () => {
    const submittedAt = new Date('2026-06-01T00:00:00.000Z');
    const pausedMs = 2 * HOUR_MS;
    const now = new Date('2026-06-02T03:30:00.000Z'); // 27.5h - 2h = 25.5h -> 90 min overdue
    const res = getVerificationSla({
      submittedAt,
      pausedMs,
      slaHours: 24,
      dueSoonHours: 4,
      now,
    });
    expect(res.state).toBe(VERIFICATION_SLA_STATES.OVERDUE);
    expect(res.overdueMinutes).toBe(90);
    expect(res.remainingMinutes).toBe(-90);
    expect(res.deadline).toBeInstanceOf(Date);
  });
});
