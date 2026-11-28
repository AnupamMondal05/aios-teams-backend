import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    teamMember: { findMany: vi.fn() },
    team: { findMany: vi.fn() },
    project: { findUnique: vi.fn(), findMany: vi.fn() },
    task: { groupBy: vi.fn(), count: vi.fn(), findMany: vi.fn() },
    meeting: { findMany: vi.fn() },
    meetingSummary: { findMany: vi.fn() },
    $transaction: vi.fn()
  }
}));

vi.mock('../../src/services/audit.service.js', () => ({
  listRecentActivities: vi.fn().mockResolvedValue([])
}));

const { prisma } = await import('../../src/config/database.js');
const { resolveDashboardScope, getProjectCompletions, getTeamProductivity } =
  await import('../../src/modules/dashboard/dashboard.service.js');

describe('dashboard service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects team filters outside the signed-in user memberships', async () => {
    prisma.teamMember.findMany.mockResolvedValue([{ teamId: 'own-team' }]);

    await expect(resolveDashboardScope('user-id', { teamId: 'other-team' }))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.project.findUnique).not.toHaveBeenCalled();
  });

  it('includes zero-task projects in completion results', async () => {
    prisma.task.groupBy.mockResolvedValue([
      { projectId: 'active-project', status: 'COMPLETED', _count: { _all: 2 } }
    ]);
    prisma.project.findMany.mockResolvedValue([
      { id: 'active-project', name: 'Active', teamId: 'team-id' },
      { id: 'empty-project', name: 'Empty', teamId: 'team-id' }
    ]);

    const result = await getProjectCompletions(
      { teamIds: ['team-id'] },
      {}
    );
    expect(result).toEqual([
      { id: 'active-project', name: 'Active', teamId: 'team-id', total: 2, completed: 2, percentComplete: 100 },
      { id: 'empty-project', name: 'Empty', teamId: 'team-id', total: 0, completed: 0, percentComplete: 0 }
    ]);
    expect(prisma.project.findMany.mock.calls[0][0].where.teamId.in).toEqual(['team-id']);
  });

  it('retains teams with no tasks in productivity output', async () => {
    prisma.teamMember.findMany
      .mockResolvedValueOnce([{ teamId: 'team-id' }])
      .mockResolvedValueOnce([]);
    prisma.task.groupBy.mockResolvedValue([]);
    prisma.team.findMany.mockResolvedValue([
      { id: 'team-id', name: 'Team' }
    ]);
    const result = await getTeamProductivity('user-id', {});
    expect(result.teams).toEqual([
      { id: 'team-id', name: 'Team', total: 0, completed: 0, inProgress: 0, pending: 0, completionPercent: 0 }
    ]);
  });
});
