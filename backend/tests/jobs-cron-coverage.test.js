import { jest } from '@jest/globals';

const mockSchedule = jest.fn((_expr, fn, _opts) => ({
  fn,
  stop: jest.fn(),
}));

const mockRunExpiryCheck = jest.fn();
const mockRunDailyDigestJob = jest.fn();
const mockRunHourlyMaintenanceJob = jest.fn();
const mockJobRunFindOne = jest.fn();

jest.unstable_mockModule('node-cron', () => ({
  default: { schedule: mockSchedule },
  schedule: mockSchedule,
}));

jest.unstable_mockModule('../src/models/JobRun.js', () => ({
  default: { findOne: mockJobRunFindOne },
}));

jest.unstable_mockModule('../src/services/expiry.service.js', () => ({
  runExpiryCheck: mockRunExpiryCheck,
}));

jest.unstable_mockModule('../src/services/digest.service.js', () => ({
  runDailyDigestJob: mockRunDailyDigestJob,
}));

jest.unstable_mockModule('../src/services/hourly.service.js', () => ({
  runHourlyMaintenanceJob: mockRunHourlyMaintenanceJob,
}));

const envMod = await import('../src/config/env.js');
const env = envMod.default;
const expiryJob = await import('../src/jobs/expiry.job.js');
const notificationJob = await import('../src/jobs/notification.job.js');

describe('Scheduled Cron Jobs & Startup Catchups (expiry.job.js & notification.job.js)', () => {
  const savedCron = env.ENABLE_INTERNAL_CRON;
  const savedSchedule = env.EXPIRY_CRON_SCHEDULE;
  const savedHour = env.DIGEST_SEND_HOUR_IST;

  beforeEach(() => {
    jest.clearAllMocks();
    env.ENABLE_INTERNAL_CRON = true;
    env.EXPIRY_CRON_SCHEDULE = '10 0 * * *';
    env.DIGEST_SEND_HOUR_IST = 8;
  });

  afterAll(() => {
    env.ENABLE_INTERNAL_CRON = savedCron;
    env.EXPIRY_CRON_SCHEDULE = savedSchedule;
    env.DIGEST_SEND_HOUR_IST = savedHour;
  });

  test('expiry.job.js skips scheduling when ENABLE_INTERNAL_CRON is false', () => {
    env.ENABLE_INTERNAL_CRON = false;
    expiryJob.initExpiryJob();
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  test('expiry.job.js schedules cron in Asia/Kolkata and handles normal, skipped, and error ticks', async () => {
    expiryJob.initExpiryJob();
    expect(mockSchedule).toHaveBeenCalledWith(
      '10 0 * * *',
      expect.any(Function),
      { timezone: 'Asia/Kolkata' }
    );

    const tick = mockSchedule.mock.calls[0][1];

    mockRunExpiryCheck.mockResolvedValueOnce({
      skipped: false,
      durationMs: 12,
      stats: { scanned: 5, priorityChanged: 1, newlyExpired: 1, notificationsCreated: 2 },
    });
    await tick();

    mockRunExpiryCheck.mockResolvedValueOnce({ skipped: true, reason: 'locked' });
    await tick();

    mockRunExpiryCheck.mockRejectedValueOnce(new Error('db failure'));
    await tick();

    expect(mockRunExpiryCheck).toHaveBeenCalledTimes(3);
  });

  test('expiry.job.js runStartupCatchupIfRequired skips when recent run exists and runs catchup when absent', async () => {
    mockJobRunFindOne.mockResolvedValueOnce({ _id: 'recent' });
    await expiryJob.runStartupCatchupIfRequired();
    expect(mockRunExpiryCheck).not.toHaveBeenCalled();

    mockJobRunFindOne.mockResolvedValueOnce(null);
    mockRunExpiryCheck.mockResolvedValueOnce({
      skipped: false,
      durationMs: 5,
      stats: { newlyExpired: 0, priorityChanged: 0 },
    });
    await expiryJob.runStartupCatchupIfRequired();
    await Promise.resolve();
    expect(mockRunExpiryCheck).toHaveBeenCalledWith({
      trigger: 'startup_catchup',
      dryRun: false,
    });

    mockJobRunFindOne.mockResolvedValueOnce(null);
    mockRunExpiryCheck.mockResolvedValueOnce({ skipped: true, reason: 'already running' });
    await expiryJob.runStartupCatchupIfRequired();
    await Promise.resolve();

    mockJobRunFindOne.mockResolvedValueOnce(null);
    mockRunExpiryCheck.mockRejectedValueOnce(new Error('catchup boom'));
    await expiryJob.runStartupCatchupIfRequired();
    await Promise.resolve();

    mockJobRunFindOne.mockRejectedValueOnce(new Error('query boom'));
    await expiryJob.runStartupCatchupIfRequired();
  });

  test('notification.job.js skips init when disabled, schedules hourly & digest when enabled, executes ticks, stops cleanly, and handles catchup', async () => {
    env.ENABLE_INTERNAL_CRON = false;
    notificationJob.initNotificationJobs();
    expect(mockSchedule).not.toHaveBeenCalled();

    env.ENABLE_INTERNAL_CRON = true;
    env.DIGEST_SEND_HOUR_IST = 9;
    notificationJob.initNotificationJobs();

    expect(mockSchedule).toHaveBeenCalledWith(
      '7 * * * *',
      expect.any(Function),
      { timezone: 'Asia/Kolkata' }
    );
    expect(mockSchedule).toHaveBeenCalledWith(
      '0 9 * * *',
      expect.any(Function),
      { timezone: 'Asia/Kolkata' }
    );

    const hourlyTick = mockSchedule.mock.calls[0][1];
    const digestTick = mockSchedule.mock.calls[1][1];

    mockRunHourlyMaintenanceJob.mockResolvedValueOnce({ skipped: false });
    await hourlyTick();
    mockRunHourlyMaintenanceJob.mockRejectedValueOnce(new Error('hourly err'));
    await hourlyTick();

    mockRunDailyDigestJob.mockResolvedValueOnce({ skipped: false });
    await digestTick();
    mockRunDailyDigestJob.mockRejectedValueOnce(new Error('digest err'));
    await digestTick();

    notificationJob.stopNotificationJobs();
    const hourlyTaskResult = mockSchedule.mock.results[0].value;
    const digestTaskResult = mockSchedule.mock.results[1].value;
    expect(hourlyTaskResult.stop).toHaveBeenCalled();
    expect(digestTaskResult.stop).toHaveBeenCalled();

    // Hourly startup catchup: skipped if recent exists
    mockJobRunFindOne.mockResolvedValueOnce({ _id: 'recent-hourly' });
    await notificationJob.runHourlyStartupCatchupIfRequired();
    expect(mockRunHourlyMaintenanceJob).toHaveBeenCalledTimes(2);

    // Hourly startup catchup: triggers when absent (normal, skipped, and error)
    mockJobRunFindOne.mockResolvedValueOnce(null);
    mockRunHourlyMaintenanceJob.mockResolvedValueOnce({
      skipped: false,
      durationMs: 7,
      stats: { pickupReminders: { sent: 2 } },
    });
    await notificationJob.runHourlyStartupCatchupIfRequired();
    await Promise.resolve();

    mockJobRunFindOne.mockResolvedValueOnce(null);
    mockRunHourlyMaintenanceJob.mockResolvedValueOnce({ skipped: true, reason: 'busy' });
    await notificationJob.runHourlyStartupCatchupIfRequired();
    await Promise.resolve();

    mockJobRunFindOne.mockResolvedValueOnce(null);
    mockRunHourlyMaintenanceJob.mockRejectedValueOnce(new Error('catchup hourly fail'));
    await notificationJob.runHourlyStartupCatchupIfRequired();
    await Promise.resolve();

    mockJobRunFindOne.mockRejectedValueOnce(new Error('findOne fail'));
    await notificationJob.runHourlyStartupCatchupIfRequired();
  });
});
