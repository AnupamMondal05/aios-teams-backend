import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    auditLog: { create: vi.fn(), findMany: vi.fn() }
  }
}));

const { prisma } = await import('../../src/config/database.js');
const { recordActivity, listRecentActivities } =
  await import('../../src/services/audit.service.js');

describe('audit service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('writes an activity event through the supplied transaction client', async () => {
    const tx = { auditLog: { create: vi.fn().mockResolvedValue({ id: 'event-id' }) } };
    const event = {
      actorUserId: 'user-id',
      teamId: 'team-id',
      action: 'task.created',
      resourceType: 'task',
      resourceId: 'task-id',
      summary: 'Created task'
    };

    await recordActivity(event, tx);

    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: event });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('scopes activity queries by authorized teams and project', async () => {
    prisma.auditLog.findMany.mockResolvedValue([]);

    await listRecentActivities({
      teamIds: ['team-id'],
      projectId: 'project-id',
      from: new Date('2026-01-01T00:00:00.000Z'),
      limit: 10
    });

    expect(prisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          teamId: { in: ['team-id'] },
          metadata: { path: ['projectId'], equals: 'project-id' }
        }),
        take: 10
      })
    );
  });

  it('does not query activities when the user has no teams', async () => {
    await expect(listRecentActivities({ teamIds: [], limit: 10 })).resolves.toEqual([]);
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
  });
});
