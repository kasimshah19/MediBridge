import JobRun from '../models/JobRun.js';
import { captureJobFailureSafe } from '../config/monitoring.js';
import { processDuePushDeliveries } from './push.service.js';
import { processHourlyPickupTasks } from './pickup.service.js';
import { processHourlyInventoryAlerts } from './inventory.service.js';
import { processDisposalReminders } from './disposal.service.js';
import { refreshAllVerifiedOrgStats } from './orgStats.service.js';
import { processVerificationSlaEscalations } from '../jobs/verificationSla.job.js';
import { processPendingOutboxEvents } from './outbox.service.js';

const HOURLY_LOCK_WINDOW_MS = 10 * 60 * 1000;

/**
 * Runs hourly maintenance tasks with atomic JobRun locking:
 * - Retries due Web Push deliveries (respecting quiet hours backoff)
 * - Part 4 extension hook: pickup reminders & no-show prompts
 * - Part 5 extension hook: NGO inventory expiry alerts
 */
export async function runHourlyMaintenanceJob({
  now = new Date(),
  dryRun = false,
  trigger = 'cron',
  triggeredBy = null,
} = {}) {
  const asOfMs = now instanceof Date && !Number.isNaN(now.getTime()) ? now.getTime() : Date.now();
  const staleCutoff = new Date(Math.min(Date.now(), asOfMs) - HOURLY_LOCK_WINDOW_MS);
  const existingRunning = await JobRun.findOne({
    name: 'hourly_maintenance',
    status: 'running',
    startedAt: { $gte: staleCutoff },
  });
  if (existingRunning) {
    return { skipped: true, reason: 'Hourly maintenance job is already running.' };
  }

  await JobRun.updateMany(
    { name: 'hourly_maintenance', status: 'running', startedAt: { $lt: staleCutoff } },
    { $set: { status: 'failed', finishedAt: new Date(), error: 'Timed out stale lock' } }
  );

  const startTime = Date.now();
  let jobRun;
  try {
    jobRun = await JobRun.create({
      name: 'hourly_maintenance',
      trigger,
      triggeredBy,
      dryRun: Boolean(dryRun),
      asOf: now,
      status: 'running',
      startedAt: new Date(),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return { skipped: true, reason: 'Hourly maintenance job is already running.' };
    }
    throw err;
  }

  try {
    const pushStats = await processDuePushDeliveries({ now, dryRun: Boolean(dryRun) });
    const { pickupReminders, noShowPrompts } = await processHourlyPickupTasks({
      now,
      dryRun: Boolean(dryRun),
    });

    const inventoryAlerts = await processHourlyInventoryAlerts({
      now,
      dryRun: Boolean(dryRun),
    });

    const disposalReminders = await processDisposalReminders({
      now,
      dryRun: Boolean(dryRun),
    });

    const orgStatsRefresh = await refreshAllVerifiedOrgStats({
      now,
      dryRun: Boolean(dryRun),
    });

    const routingAlerts = await (await import('./routing.service.js')).processHourlyRoutingAlerts({
      now,
      dryRun: Boolean(dryRun),
    });

    const anomalyAlerts = await (await import('./anomaly.service.js')).processHourlyAnomalyAlerts({
      now,
      dryRun: Boolean(dryRun),
    });

    const verificationSlaEscalations = await processVerificationSlaEscalations({
      now,
      dryRun: Boolean(dryRun),
    });

    const outboxStats = await processPendingOutboxEvents({
      now,
      dryRun: Boolean(dryRun),
    });

    const durationMs = Date.now() - startTime;
    jobRun.status = 'success';
    jobRun.finishedAt = new Date();
    jobRun.durationMs = durationMs;
    jobRun.stats = {
      scanned:
        (pushStats.due || 0) +
        (pickupReminders.sent || 0) +
        (noShowPrompts.flagged || 0) +
        (inventoryAlerts.scannedLots || 0) +
        (disposalReminders.scanned || 0) +
        (routingAlerts.scanned || 0) +
        (anomalyAlerts.scannedDetectors || 0) +
        (verificationSlaEscalations.scanned || 0) +
        (outboxStats.scanned || 0),
      notificationsCreated:
        (pushStats.sent || 0) +
        (pickupReminders.sent || 0) +
        (noShowPrompts.flagged || 0) +
        (inventoryAlerts.notified || 0) +
        (disposalReminders.notifiedDonors || 0) +
        (routingAlerts.notificationsCreated || 0) +
        (anomalyAlerts.notificationsCreated || 0) +
        (verificationSlaEscalations.notificationsCreated || 0) +
        (outboxStats.sent || 0),
    };
    await jobRun.save();

    return {
      skipped: false,
      dryRun: Boolean(dryRun),
      jobRunId: String(jobRun._id),
      stats: {
        pushDeliveries: pushStats,
        pickupReminders,
        noShowPrompts,
        inventoryAlerts,
        disposalReminders,
        orgStatsRefresh,
        routingAlerts,
        anomalyAlerts,
        verificationSlaEscalations,
        outbox: outboxStats,
      },
      durationMs,
    };
  } catch (err) {
    jobRun.status = 'failed';
    jobRun.finishedAt = new Date();
    jobRun.durationMs = Date.now() - startTime;
    jobRun.error = err.message;
    await jobRun.save().catch(() => {});
    captureJobFailureSafe('hourly_maintenance', err, {
      trigger,
      runId: jobRun?._id,
      durationMs: jobRun.durationMs,
    });
    throw err;
  }
}
