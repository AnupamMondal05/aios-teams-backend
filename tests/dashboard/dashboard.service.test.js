import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    teamMember: { findMany: vi.fn() },
    team: { findMany: vi.fn() },
    project: { findUnique: vi.fn(), findMany: vi.fn() },
    task: { groupBy: vi.fn(), count: vi.fn(), findMany: vi.fn() },
    meeting: { findMany: vi.fn() },
    meetingSummary: { findMany: vi.fn() },
    $transaction: vi.fn(),
    $queryRaw: vi.fn()
  }
}));

vi.mock('../../src/services/audit.service.js', () => ({
  listRecentActivities: vi.fn().mockResolvedValue([])
}));

const { prisma } = await import('../../src/config/database.js');
const {
  resolveDashboardScope,
  getProjectCompletions,
  getTeamProductivity,
  getOverview
} =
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

  it('returns previous-period comparisons and weekly task time series', async () => {
    prisma.teamMember.findMany
      .mockResolvedValueOnce([{ teamId: 'team-id' }]);
    prisma.task.groupBy
      .mockResolvedValueOnce([{ status: 'TODO', _count: { _all: 2 } }])
      .mockResolvedValueOnce([]);
    prisma.task.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1);
    prisma.task.findMany.mockResolvedValue([]);
    prisma.meeting.findMany.mockResolvedValue([]);
    prisma.meetingSummary.findMany.mockResolvedValue([]);
    prisma.project.findMany.mockResolvedValue([]);
    prisma.$queryRaw.mockResolvedValue([
      { week: new Date('2030-01-07T00:00:00.000Z'), created: 4, completed: 2 }
    ]);

    const result = await getOverview('user-id', {
      from: new Date('2030-01-01T00:00:00.000Z'),
      to: new Date('2030-01-31T00:00:00.000Z'),
      weeks: 4
    });

    expect(result.trends).toMatchObject({
      createdTasks: { current: 3, previous: 1 },
      completedTasks: { current: 2, previous: 1 }
    });
    expect(result.weeklyTaskActivity).toEqual([
      { week: '2030-01-07T00:00:00.000Z', created: 4, completed: 2 }
    ]);
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
  });
});
