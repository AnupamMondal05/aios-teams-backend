import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    task: {
      groupBy: vi.fn()
    },
    project: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn()
    }
  }
}));
vi.mock('../../src/services/audit.service.js', () => ({
  recordActivity: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const { createProject, getProjectProgress, listProjects } =
  await import('../../src/modules/projects/projects.service.js');

describe('projects service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calculates progress using grouped database counts', async () => {
    prisma.task.groupBy.mockResolvedValue([
      { status: 'TODO', _count: { _all: 2 } },
      { status: 'IN_PROGRESS', _count: { _all: 1 } },
      { status: 'COMPLETED', _count: { _all: 1 } }
    ]);

    await expect(getProjectProgress('project-id')).resolves.toEqual({
      completed: 1,
      total: 4,
      percentComplete: 25
    });
    expect(prisma.task.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { projectId: 'project-id' },
      _count: { _all: true }
    });
  });

  it('maps duplicate project names to a conflict response', async () => {
    prisma.$transaction.mockImplementation((operation) =>
      operation({
        project: {
          create: vi.fn().mockRejectedValue({ code: 'P2002' })
        }
      })
    );

    await expect(
      createProject('team-id', 'user-id', { name: 'Duplicate' })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('adds database-aggregated project metrics to list items', async () => {
    prisma.project.findMany.mockResolvedValue([{
      id: 'project-id',
      team: { _count: { members: 3 } },
      _count: { tasks: 4, meetings: 2 }
    }]);
    prisma.task.groupBy.mockResolvedValue([
      { projectId: 'project-id', status: 'COMPLETED', _count: { _all: 1 } },
      { projectId: 'project-id', status: 'TODO', _count: { _all: 3 } }
    ]);

    await expect(listProjects('team-id')).resolves.toMatchObject([{
      id: 'project-id',
      taskCount: 4,
      meetingCount: 2,
      memberCount: 3,
      progress: { completed: 1, total: 4, percentComplete: 25 }
    }]);
    expect(prisma.task.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      by: ['projectId', 'status']
    }));
  });
});
