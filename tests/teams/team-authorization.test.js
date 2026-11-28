import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    teamMember: {
      findUnique: vi.fn()
    },
    project: {
      findUnique: vi.fn()
    },
    task: {
      findUnique: vi.fn()
    }
  }
}));

const { prisma } = await import('../../src/config/database.js');
const {
  requireProjectMember,
  requireTaskPermission,
  requireTeamMember,
  requireTeamRole
} = await import('../../src/middleware/team-authorization.js');

describe('team authorization middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hides a team from a user without membership', async () => {
    prisma.teamMember.findUnique.mockResolvedValue(null);
    const next = vi.fn();

    await requireTeamMember({ params: { teamId: 'team-id' }, auth: { userId: 'user-id' } }, {}, next);

    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 404 });
  });

  it('does not disclose a cross-team project', async () => {
    prisma.project.findUnique.mockResolvedValue({ id: 'project-id', teamId: 'other-team' });
    prisma.teamMember.findUnique.mockResolvedValue(null);
    const next = vi.fn();

    await requireProjectMember(
      { params: { projectId: 'project-id' }, auth: { userId: 'user-id' } },
      {},
      next
    );

    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 404 });
  });

  it('denies a member role where manager access is required', () => {
    const next = vi.fn();

    requireTeamRole('ADMIN', 'MANAGER')(
      { teamMembership: { role: 'MEMBER' } },
      {},
      next
    );

    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 403 });
  });

  it('allows a member to manage only an assigned or self-created task', () => {
    const next = vi.fn();

    requireTaskPermission()(
      {
        auth: { userId: 'actor' },
        teamMembership: { role: 'MEMBER' },
        task: { assigneeId: 'other', createdById: 'other' }
      },
      {},
      next
    );

    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 403 });
  });
});
