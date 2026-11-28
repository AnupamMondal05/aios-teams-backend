import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    user: {
      findFirst: vi.fn()
    }
  }
}));

const { prisma } = await import('../../src/config/database.js');
const { getUserById } = await import('../../src/modules/users/users.service.js');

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
});
