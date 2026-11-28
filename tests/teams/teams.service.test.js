import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    teamMember: {
      findUnique: vi.fn(),
      count: vi.fn(),
      delete: vi.fn(),
      update: vi.fn()
    }
  }
}));
vi.mock('../../src/services/audit.service.js', () => ({
  recordActivity: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const { createTeam, removeMember, updateMemberRole, createInvitation } =
  await import('../../src/modules/teams/teams.service.js');

describe('teams service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates the team and creator admin membership in one transaction', async () => {
    const tx = {
      team: {
        create: vi.fn().mockResolvedValue({
          id: 'team-id',
          name: 'Team',
          description: null,
          createdById: 'user-id'
        })
      }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    const result = await createTeam('user-id', { name: 'Team' });

    expect(result.role).toBe('ADMIN');
    expect(tx.team.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Team',
          createdById: 'user-id',
          members: { create: { userId: 'user-id', role: 'ADMIN' } }
        }
      })
    );
  });

  it('prevents removing the last admin', async () => {
    const tx = {
      teamMember: {
        findUnique: vi.fn().mockResolvedValue({ role: 'ADMIN' }),
        count: vi.fn().mockResolvedValue(1),
        delete: vi.fn()
      }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    await expect(
      removeMember({ teamId: 'team-id', actorRole: 'ADMIN', targetUserId: 'admin-id' })
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(tx.teamMember.delete).not.toHaveBeenCalled();
  });

  it('prevents demoting the last admin', async () => {
    const tx = {
      teamMember: {
        findUnique: vi.fn().mockResolvedValue({ role: 'ADMIN' }),
        count: vi.fn().mockResolvedValue(1),
        update: vi.fn()
      }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    await expect(
      updateMemberRole({
        teamId: 'team-id',
        actorRole: 'ADMIN',
        targetUserId: 'admin-id',
        role: 'MEMBER'
      })
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(tx.teamMember.update).not.toHaveBeenCalled();
  });

  it('does not allow managers to invite administrators', async () => {
    await expect(
      createInvitation({
        teamId: 'team-id',
        actorId: 'manager-id',
        actorName: 'Manager',
        actorRole: 'MANAGER',
        email: 'person@example.test',
        role: 'ADMIN'
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
