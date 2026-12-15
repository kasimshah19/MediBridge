import cron from 'node-cron';
import env from '../config/env.js';
import JobRun from '../models/JobRun.js';
import { runDailyDigestJob } from '../services/digest.service.js';
import { runHourlyMaintenanceJob } from '../services/hourly.service.js';

let hourlyTask = null;
let digestTask = null;

/**
 * Initializes internal node-cron runners for hourly maintenance (push retries)
 * and daily digest (~08:00 IST) when ENABLE_INTERNAL_CRON=true.
 */
export const initNotificationJobs = () => {
  if (!env.ENABLE_INTERNAL_CRON) {
    return;
  }

  const sendHour = Number.isInteger(env.DIGEST_SEND_HOUR_IST)
    ? Math.max(0, Math.min(23, env.DIGEST_SEND_HOUR_IST))
    : 8;

  hourlyTask = cron.schedule(
    '7 * * * *',
    async () => {
      try {
        await runHourlyMaintenanceJob({ trigger: 'cron', dryRun: false });
      } catch (err) {
        console.error('❌ [CRON] Hourly job failed:', err.message);
      }
    },
    { timezone: 'Asia/Kolkata' }
  );

  digestTask = cron.schedule(
    `0 ${sendHour} * * *`,
    async () => {
      try {
        await runDailyDigestJob({ trigger: 'cron', dryRun: false });
      } catch (err) {
        console.error('❌ [CRON] Daily digest job failed:', err.message);
      }
    },
    { timezone: 'Asia/Kolkata' }
  );

  console.log(
    `⏰ Initializing notification cron jobs [hourly: 7 * * * *, digest: 0 ${sendHour} * * *] (Asia/Kolkata)...`
  );
};

export const stopNotificationJobs = () => {
  hourlyTask?.stop();
  digestTask?.stop();
};

/**
 * Startup catch-up for hourly maintenance (pickup reminders, no-show prompts,
 * push retries, inventory alerts, disposal reminders) after free-tier cold starts.
 */
export const runHourlyStartupCatchupIfRequired = async () => {
  try {
    const fiftyFiveMinAgo = new Date(Date.now() - 55 * 60 * 1000);
    const lastSuccess = await JobRun.findOne({
      name: 'hourly_maintenance',
      status: 'success',
      dryRun: false,
      finishedAt: { $gte: fiftyFiveMinAgo },
    });

    if (!lastSuccess) {
      console.log('⚡ [CATCHUP] No successful hourly maintenance in past 55m. Running startup catchup...');
      runHourlyMaintenanceJob({
        trigger: 'startup_catchup',
        dryRun: false,
      })
        .then((res) => {
          if (res.skipped) {
            console.log(`ℹ️ [CATCHUP] Hourly catchup skipped: ${res.reason}`);
          } else {
            console.log(
              `✅ [CATCHUP] Hourly maintenance finished in ${res.durationMs}ms (notifications=${
                res.stats?.pickupReminders?.sent || 0
              } pickup reminders)`
            );
          }
        })
        .catch((err) => {
          console.error('❌ [CATCHUP] Hourly maintenance failed:', err.message);
        });
    }
  } catch (err) {
    console.error('❌ [CATCHUP] Failed checking hourly maintenance status:', err.message);
  }
};
