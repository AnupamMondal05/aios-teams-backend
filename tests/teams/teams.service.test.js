import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    teamMember: {
      findUnique: vi.fn(),
      count: vi.fn(),
      delete: vi.fn(),
      update: vi.fn()
    },
    teamInvitation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn()
    }
  }
}));
vi.mock('../../src/services/audit.service.js', () => ({
  recordActivity: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const {
  createTeam,
  removeMember,
  updateMemberRole,
  createInvitation,
  listMyPendingInvitations,
  respondToInvitationById,
  revokeTeamInvitation
} =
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

  it('lists invitations for the normalized authenticated email', async () => {
    prisma.teamInvitation.findMany.mockResolvedValue([]);

    await listMyPendingInvitations(' PERSON@example.test ');

    expect(prisma.teamInvitation.findMany.mock.calls[0][0].where).toMatchObject({
      email: 'person@example.test',
      acceptedAt: null,
      revokedAt: null
    });
  });

  it('accepts an invitation by ID only for the matching email and creates membership atomically', async () => {
    prisma.teamInvitation.findFirst.mockResolvedValue({
      id: 'invitation-id',
      teamId: 'team-id',
      role: 'MEMBER'
    });
    const tx = {
      teamInvitation: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      teamMember: { create: vi.fn() }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    await respondToInvitationById({
      invitationId: 'invitation-id',
      userId: 'user-id',
      email: 'Person@example.test',
      action: 'accept'
    });

    expect(prisma.teamInvitation.findFirst.mock.calls[0][0].where.email).toBe('person@example.test');
    expect(tx.teamMember.create).toHaveBeenCalledWith({
      data: { teamId: 'team-id', userId: 'user-id', role: 'MEMBER' }
    });
  });

  it('limits managers to revoking member-role invitations', async () => {
    prisma.teamInvitation.updateMany.mockResolvedValue({ count: 1 });

    await revokeTeamInvitation('team-id', 'invitation-id', 'MANAGER');

    expect(prisma.teamInvitation.updateMany.mock.calls[0][0].where).toMatchObject({
      teamId: 'team-id',
      role: 'MEMBER'
    });
  });
});
