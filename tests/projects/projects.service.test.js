import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    task: {
      groupBy: vi.fn()
    },
    project: {
      create: vi.fn()
    }
  }
}));
vi.mock('../../src/services/audit.service.js', () => ({
  recordActivity: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const { createProject, getProjectProgress } =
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
});
