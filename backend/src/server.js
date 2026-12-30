import env from './config/env.js';
import {
  initErrorMonitoring,
  captureExceptionSafe,
  flushMonitoringSafe,
} from './config/monitoring.js';
import connectDB from './config/db.js';
import syncDatabaseCollections from './config/syncDatabase.js';
import { initExpiryJob, runStartupCatchupIfRequired } from './jobs/expiry.job.js';
import {
  initNotificationJobs,
  runHourlyStartupCatchupIfRequired,
} from './jobs/notification.job.js';
import app from './app.js';

const PORT = env.PORT;

/**
 * Start the server:
 * 1. Connect to MongoDB Atlas
 * 2. Synchronize collections and indexes
 * 3. Start listening on the designated PORT
 */
const startServer = async () => {
  initErrorMonitoring();

  // Connect to MongoDB
  const conn = await connectDB();

  // If connected, sync all collections & indexes and start scheduled jobs
  if (conn) {
    await syncDatabaseCollections();
    initExpiryJob();
    initNotificationJobs();
    runStartupCatchupIfRequired();
    runHourlyStartupCatchupIfRequired();
  }

  const server = app.listen(PORT, () => {
    console.log(`🚀 MediBridge API running on port ${PORT}`);
    console.log(`🌍 Environment: ${env.NODE_ENV}`);
    console.log(`📡 Health check: http://localhost:${PORT}/api/health`);
  });

  // Handle uncaught exceptions
  process.on('uncaughtException', (err) => {
    console.error('❌ Uncaught Exception:', err?.message || err);
    captureExceptionSafe(err, {
      statusCode: 500,
      route: 'process.uncaughtException',
      module: 'process',
    });
    flushMonitoringSafe(1500)
      .catch(() => {})
      .finally(() => {
        server.close(() => process.exit(1));
        setTimeout(() => process.exit(1), 2000).unref();
      });
  });

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (err) => {
    console.error('❌ Unhandled Rejection:', err?.message || err);
    captureExceptionSafe(err, {
      statusCode: 500,
      route: 'process.unhandledRejection',
      module: 'process',
    });
    flushMonitoringSafe(1500)
      .catch(() => {})
      .finally(() => {
        server.close(() => {
          process.exit(1);
        });
      });
  });

  // Graceful shutdown on SIGTERM
  process.on('SIGTERM', () => {
    console.log('👋 SIGTERM received. Shutting down gracefully...');
    server.close(() => {
      console.log('💤 Server closed');
      process.exit(0);
    });
  });
};

startServer();
