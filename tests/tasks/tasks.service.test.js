import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    task: {
      findMany: vi.fn(),
      count: vi.fn(),
      findUnique: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn()
    },
    project: {
      findUnique: vi.fn()
    },
    teamMember: {
      findUnique: vi.fn()
    }
  }
}));
vi.mock('../../src/services/audit.service.js', () => ({
  recordActivity: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const { createTask, listTasks, updateTaskPosition } =
  await import('../../src/modules/tasks/tasks.service.js');

describe('tasks service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.project.findUnique.mockResolvedValue({
      id: 'query-project',
      teamId: 'team-id'
    });
    prisma.teamMember.findUnique.mockResolvedValue({ id: 'membership-id' });
  });

  it('applies filters, pagination, sorting, and team membership scope', async () => {
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);
    prisma.$transaction.mockResolvedValue([[], 0]);

    const result = await listTasks({
      userId: 'user-id',
      filters: {
        projectId: 'query-project',
        assigneeId: 'assignee-id',
        overdue: true,
        upcoming: false,
        upcomingDays: 7,
        page: 2,
        limit: 10,
        sortBy: 'dueDate',
        sortOrder: 'asc'
      }
    });

    const query = prisma.task.findMany.mock.calls[0][0];
    expect(query.where.team.members.some.userId).toBe('user-id');
    expect(query.where.projectId).toBe('query-project');
    expect(query.where.assigneeId).toBe('assignee-id');
    expect(query.where.AND).toHaveLength(2);
    expect(query.skip).toBe(10);
    expect(query.take).toBe(10);
    expect(query.orderBy[0]).toEqual({ dueDate: 'asc' });
    expect(result.pagination.totalPages).toBe(0);
  });

  it('does not let a project query override the route project scope', async () => {
    prisma.task.findMany.mockResolvedValue([]);
    prisma.task.count.mockResolvedValue(0);
    prisma.$transaction.mockResolvedValue([[], 0]);

    await listTasks({
      userId: 'user-id',
      projectId: 'route-project',
      filters: {
        projectId: 'other-project',
        page: 1,
        limit: 20,
        sortBy: 'createdAt',
        sortOrder: 'desc'
      }
    });

    expect(prisma.task.findMany.mock.calls[0][0].where.projectId).toBe('route-project');
  });

  it('hides a project filter from users outside its team', async () => {
    prisma.project.findUnique.mockResolvedValue({
      id: 'query-project',
      teamId: 'other-team'
    });
    prisma.teamMember.findUnique.mockResolvedValue(null);

    await expect(
      listTasks({
        userId: 'user-id',
        filters: {
          projectId: 'query-project',
          page: 1,
          limit: 20,
          sortBy: 'createdAt',
          sortOrder: 'desc'
        }
      })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.task.findMany).not.toHaveBeenCalled();
  });

  it('rejects an assignee outside the project team', async () => {
    const tx = {
      project: { findUnique: vi.fn().mockResolvedValue({ id: 'project-id', teamId: 'team-id' }) },
      teamMember: { findUnique: vi.fn().mockResolvedValueOnce({ id: 'actor-membership' }).mockResolvedValueOnce(null) },
      task: { aggregate: vi.fn(), create: vi.fn() }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    await expect(
      createTask({
        projectId: 'project-id',
        userId: 'actor-id',
        data: { title: 'Task', assigneeId: 'outside-user' }
      })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(tx.task.create).not.toHaveBeenCalled();
  });

  it('reindexes all tasks in a Kanban column transactionally', async () => {
    const task = {
      id: 'task-2',
      teamId: 'team-id',
      projectId: 'project-id',
      assigneeId: null,
      createdById: 'actor-id',
      status: 'TODO',
      position: 1
    };
    const tx = {
      task: {
        findUnique: vi.fn().mockResolvedValue(task),
        findMany: vi.fn().mockResolvedValue([{ id: 'task-1' }, { id: 'task-3' }]),
        update: vi.fn().mockResolvedValue({}),
        findUniqueOrThrow: vi.fn()
      },
      teamMember: {
        findUnique: vi.fn().mockResolvedValue({ role: 'ADMIN' })
      }
    };
    tx.task.findUnique
      .mockResolvedValueOnce(task)
      .mockResolvedValueOnce({ ...task, position: 0 });
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    const result = await updateTaskPosition('task-2', 'actor-id', 0);

    expect(tx.task.update.mock.calls.map(([args]) => [args.where.id, args.data.position])).toEqual([
      ['task-2', 0],
      ['task-1', 1],
      ['task-3', 2]
    ]);
    expect(result.position).toBe(0);
  });
});
