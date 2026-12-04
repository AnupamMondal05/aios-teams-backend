import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: { task: { findMany: vi.fn() } }
}));
vi.mock('../../src/config/env.js', () => ({
  env: { DEADLINE_REMINDER_HOURS: 24 }
}));
vi.mock('../../src/services/notification.service.js', () => ({
  createDeadlineNotification: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const { createDeadlineNotification } =
  await import('../../src/services/notification.service.js');
const { checkDeadlineNotifications } =
  await import('../../src/services/deadline-notification.job.js');

describe('deadline notification job', () => {
  beforeEach(() => vi.clearAllMocks());

  it('continues past the first batch and evaluates overdue and upcoming tasks', async () => {
    const firstBatch = Array.from({ length: 500 }, (_, index) => ({
      id: `task-${index}`,
      title: 'Overdue task',
      dueDate: new Date('2024-01-01T00:00:00.000Z'),
      assigneeId: 'user-id'
    }));
    prisma.task.findMany.mockImplementation(async ({ where, cursor }) => {
      if (!cursor) return firstBatch;
      if (cursor.id === 'task-499') {
        return [{
          id: 'upcoming-task',
          title: 'Upcoming task',
          dueDate: new Date(Date.now() + 60_000),
          assigneeId: 'user-id'
        }];
      }
      return [];
    });

    await checkDeadlineNotifications();

    expect(prisma.task.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.task.findMany.mock.calls[0][0].where.OR).toHaveLength(2);
    expect(createDeadlineNotification).toHaveBeenCalledTimes(501);
    expect(createDeadlineNotification).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 'task-0', overdue: true })
    );
    expect(createDeadlineNotification).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 'upcoming-task', overdue: false })
    );
  });
});
