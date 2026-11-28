import { env } from '../config/env.js';
import { prisma } from '../config/database.js';
import { createDeadlineNotification } from './notification.service.js';

let timer;
let running = false;

async function checkDeadlineNotifications() {
  if (running) return;
  running = true;

  try {
    const now = new Date();
    const upcomingLimit = new Date(now.getTime() + env.DEADLINE_REMINDER_HOURS * 60 * 60 * 1000);
    async function notifyMatchingTasks(dueDate, overdue) {
      let cursor;
      while (true) {
        const tasks = await prisma.task.findMany({
          where: {
            status: { not: 'COMPLETED' },
            assigneeId: { not: null },
            dueDate
          },
          orderBy: { id: 'asc' },
          take: 500,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          select: { id: true, title: true, dueDate: true, assigneeId: true }
        });
        for (const task of tasks) {
          await createDeadlineNotification({
            userId: task.assigneeId,
            taskId: task.id,
            taskTitle: task.title,
            dueDate: task.dueDate,
            overdue
          });
        }
        if (tasks.length < 500) break;
        cursor = tasks[tasks.length - 1].id;
      }
    }
    await Promise.all([
      notifyMatchingTasks({ lt: now }, true),
      notifyMatchingTasks({ gte: now, lte: upcomingLimit }, false)
    ]);
  } catch (error) {
    console.error(`Deadline notification job failed (${error?.name || 'Error'}).`);
  } finally {
    running = false;
  }
}

export function startDeadlineNotificationJob() {
  if (!env.NOTIFICATION_JOB_ENABLED || timer || env.NODE_ENV === 'test') {
    return;
  }

  timer = setInterval(() => {
    void checkDeadlineNotifications();
  }, env.NOTIFICATION_JOB_INTERVAL_MS);
  timer.unref();
  void checkDeadlineNotifications();
}

export function stopDeadlineNotificationJob() {
  if (timer) {
    clearInterval(timer);
    timer = undefined;
  }
}

export { checkDeadlineNotifications };
