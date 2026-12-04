import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    user: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn()
    }
  }
}));

const { prisma } = await import('../../src/config/database.js');
const {
  getUserById,
  getNotificationPreferences,
  updateNotificationPreferences
} = await import('../../src/modules/users/users.service.js');

describe('getUserById', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('only permits another user lookup through a shared team membership', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'target-user',
      email: 'member@example.test',
      name: 'Team Member',
      avatarUrl: null,
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await getUserById('requester-user', 'target-user');

    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'target-user',
          OR: [
            { id: 'requester-user' },
            {
              memberships: {
                some: {
                  team: {
                    members: { some: { userId: 'requester-user' } }
                  }
                }
              }
            }
          ]
        }
      })
    );
  });

  it('reads and updates the complete notification preference shape for the current user', async () => {
    const preferences = {
      emailOnAssignment: true,
      emailOnDeadline: false,
      emailOnMeetingSummary: true,
      emailOnInvitation: false
    };
    prisma.user.findUnique.mockResolvedValue({ notificationPreferences: preferences });
    prisma.user.update.mockResolvedValue({ notificationPreferences: preferences });

    await expect(getNotificationPreferences('user-id')).resolves.toEqual(preferences);
    await expect(updateNotificationPreferences('user-id', preferences)).resolves.toEqual(preferences);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { notificationPreferences: preferences },
      select: { notificationPreferences: true }
    });
  });

  it('supplies false defaults for preference keys missing in legacy JSON rows', async () => {
    prisma.user.findUnique.mockResolvedValue({
      notificationPreferences: { emailOnAssignment: true }
    });

    await expect(getNotificationPreferences('user-id')).resolves.toEqual({
      emailOnAssignment: true,
      emailOnDeadline: false,
      emailOnMeetingSummary: false,
      emailOnInvitation: false
    });
  });
});
