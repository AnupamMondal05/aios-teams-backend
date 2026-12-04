import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    teamMember: { findMany: vi.fn(), findUnique: vi.fn() },
    project: { findFirst: vi.fn() },
    meeting: { findFirst: vi.fn() },
    actionItem: { findUnique: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn()
  }
}));

const { prisma } = await import('../../src/config/database.js');
const {
  listActionItems,
  updatePendingActionItem
} = await import('../../src/modules/ai/workflow-intelligence/workflow-intelligence.service.js');

describe('action item frontend gap service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('scopes list filters to membership and includes confidence', async () => {
    prisma.teamMember.findMany.mockResolvedValue([{ teamId: 'team-id' }]);
    prisma.actionItem.findMany = vi.fn().mockResolvedValue([{ id: 'item-id', confidence: 0.9 }]);
    prisma.actionItem.count = vi.fn().mockResolvedValue(1);
    prisma.$transaction.mockImplementation((queries) => Promise.all(queries));

    const result = await listActionItems('user-id', {
      teamId: 'team-id',
      page: 1,
      limit: 10
    });

    expect(prisma.actionItem.findMany.mock.calls[0][0].where.teamId.in).toEqual(['team-id']);
    expect(prisma.actionItem.findMany.mock.calls[0][0].select.confidence).toBe(true);
    expect(result.items[0].confidence).toBe(0.9);
    expect(result.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
  });

  it('allows edits only for pending items and validates the assignee team membership', async () => {
    prisma.actionItem.findUnique
      .mockResolvedValueOnce({ id: 'item-id', teamId: 'team-id', status: 'PENDING' })
      .mockResolvedValueOnce({ id: 'item-id', confidence: 0.8 });
    prisma.teamMember.findUnique.mockResolvedValue({ id: 'membership-id' });
    prisma.actionItem.updateMany.mockResolvedValue({ count: 1 });

    const result = await updatePendingActionItem('item-id', {
      title: 'Updated title',
      assigneeId: 'member-id'
    });

    expect(prisma.actionItem.updateMany.mock.calls[0][0].data).toEqual({
      suggestedTitle: 'Updated title',
      assigneeId: 'member-id'
    });
    expect(result.confidence).toBe(0.8);

    prisma.actionItem.findUnique.mockResolvedValueOnce({
      id: 'item-id',
      teamId: 'team-id',
      status: 'APPROVED'
    });
    await expect(updatePendingActionItem('item-id', { title: 'No longer editable' }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it('rejects an assignee outside the meeting team', async () => {
    prisma.actionItem.findUnique.mockResolvedValue({
      id: 'item-id',
      teamId: 'team-id',
      status: 'PENDING'
    });
    prisma.teamMember.findUnique.mockResolvedValue(null);

    await expect(updatePendingActionItem('item-id', { assigneeId: 'outsider-id' }))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(prisma.actionItem.updateMany).not.toHaveBeenCalled();
  });
});
