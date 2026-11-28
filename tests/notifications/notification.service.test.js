import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    notification: { create: vi.fn() },
    user: { findUnique: vi.fn() }
  }
}));

const { prisma } = await import('../../src/config/database.js');
const { createDeadlineNotification } =
  await import('../../src/services/notification.service.js');

describe('notification service', () => {
  it('deduplicates deadline alerts using the task and due date', async () => {
    const tx = {
      notification: {
        create: vi.fn().mockRejectedValue({ code: 'P2002' })
      }
    };
    const dueDate = new Date('2026-02-01T10:00:00.000Z');

    await expect(
      createDeadlineNotification(
        { userId: 'user-id', taskId: 'task-id', taskTitle: 'Task', dueDate },
        tx
      )
    ).resolves.toBeNull();
    expect(tx.notification.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-id',
        type: 'DEADLINE_REMINDER',
        title: 'Task deadline approaching',
        message: 'The deadline for "Task" is approaching.',
        data: { taskId: 'task-id', dueDate: dueDate.toISOString() },
        dedupeKey: `deadline:task-id:${dueDate.toISOString()}`
      }
    });
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });
});
