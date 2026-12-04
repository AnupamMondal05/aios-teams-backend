import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    teamMember: { findMany: vi.fn() },
    task: { findMany: vi.fn() },
    project: { findMany: vi.fn() },
    meeting: { findMany: vi.fn() }
  }
}));

const { prisma } = await import('../../src/config/database.js');
const { searchWorkspace } = await import('../../src/modules/search/search.service.js');

describe('workspace search', () => {
  beforeEach(() => vi.clearAllMocks());

  it('scopes every result group to teams the user belongs to', async () => {
    prisma.teamMember.findMany
      .mockResolvedValueOnce([{ teamId: 'team-id' }])
      .mockResolvedValueOnce([]);
    prisma.task.findMany.mockResolvedValue([]);
    prisma.project.findMany.mockResolvedValue([]);
    prisma.meeting.findMany.mockResolvedValue([]);
    prisma.teamMember.findMany.mockResolvedValueOnce([{ teamId: 'team-id' }]);

    await searchWorkspace('user-id', { q: 'launch' });

    expect(prisma.task.findMany.mock.calls[0][0].where.teamId.in).toEqual(['team-id']);
    expect(prisma.project.findMany.mock.calls[0][0].where.teamId.in).toEqual(['team-id']);
    expect(prisma.meeting.findMany.mock.calls[0][0].where.teamId.in).toEqual(['team-id']);
    expect(prisma.teamMember.findMany.mock.calls[1][0].where.teamId.in).toEqual(['team-id']);
    expect(prisma.task.findMany.mock.calls[0][0].take).toBe(5);
  });

  it('returns 404 when an explicit team filter is outside the user membership', async () => {
    prisma.teamMember.findMany.mockReset().mockResolvedValue([]);

    await expect(searchWorkspace('user-id', {
      q: 'launch',
      teamId: 'other-team'
    })).rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.task.findMany).not.toHaveBeenCalled();
  });
});
