import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    notification: {
      findMany: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
      deleteMany: vi.fn()
    }
  }
}));

const { prisma } = await import('../../src/config/database.js');
const {
  listNotifications,
  markNotificationRead,
  deleteNotification
} = await import('../../src/modules/notifications/notifications.service.js');

describe('notifications service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('paginates only the requesting user notifications', async () => {
    prisma.$transaction.mockResolvedValue([[], 0]);
    const result = await listNotifications('user-id', {
      page: 2,
      limit: 10,
      unreadOnly: true
    });

    expect(prisma.notification.findMany.mock.calls[0][0]).toMatchObject({
      where: { userId: 'user-id', isRead: false },
      skip: 10,
      take: 10
    });
    expect(result.pagination.totalPages).toBe(0);
  });

  it('returns not found when marking a notification owned by another user', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });
    await expect(markNotificationRead('user-id', 'foreign-id'))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'foreign-id', userId: 'user-id' },
      data: { isRead: true }
    });
  });

  it('scopes notification deletion to its owner', async () => {
    prisma.notification.deleteMany.mockResolvedValue({ count: 0 });
    await expect(deleteNotification('user-id', 'foreign-id'))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { id: 'foreign-id', userId: 'user-id' }
    });
  });
});
