import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/database.js';
import {
  startDeadlineNotificationJob,
  stopDeadlineNotificationJob
} from './services/deadline-notification.job.js';

const server = app.listen(env.PORT, () => {
  console.info(`API listening on port ${env.PORT}`);
  startDeadlineNotificationJob();
});

async function shutdown(signal) {
  console.info(`${signal} received; shutting down`);
  stopDeadlineNotificationJob();
  server.close(async (error) => {
    if (error) {
      console.error('HTTP server shutdown failed');
      process.exitCode = 1;
    }

    await prisma.$disconnect();
  });
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
