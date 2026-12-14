import cron from 'node-cron';
import env from '../config/env.js';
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
