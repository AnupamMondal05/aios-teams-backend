import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    meeting: {
      findUnique: vi.fn(),
      updateMany: vi.fn()
    },
    transcript: {
      findFirst: vi.fn()
    },
    actionItem: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn()
    }
  }
}));

vi.mock('../../src/services/notification.service.js', () => ({
  createNotification: vi.fn(),
  createTaskAssignedNotification: vi.fn()
}));

vi.mock('../../src/integrations/ai-workflow.client.js', () => ({
  extractActionItems: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const { createTaskAssignedNotification } =
  await import('../../src/services/notification.service.js');
const { extractActionItems } = await import('../../src/integrations/ai-workflow.client.js');
const {
  approveActionItem,
  convertActionItemToTask,
  extractMeetingActions
} = await import('../../src/modules/ai/workflow-intelligence/workflow-intelligence.service.js');

describe('workflow intelligence service', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('creates pending action items and records the transcript version for idempotency', async () => {
    const tx = {
      teamMember: { findMany: vi.fn() },
      actionItem: {
        create: vi.fn().mockResolvedValue({
          id: 'action-item-id',
          suggestedTitle: 'Follow up',
          status: 'PENDING'
        })
      },
      meeting: {
        findUnique: vi.fn().mockResolvedValue({ metadata: { extension: '.wav' } }),
        update: vi.fn()
      }
    };
    prisma.meeting.findUnique.mockResolvedValue({
      id: 'meeting-id',
      teamId: 'team-id',
      createdById: 'creator-id',
      processingStatus: 'PENDING',
      metadata: null
    });
    prisma.transcript.findFirst.mockResolvedValue({
      id: 'transcript-id',
      version: 3,
      content: 'Please follow up on the release.',
      language: 'en'
    });
    prisma.meeting.updateMany.mockResolvedValue({ count: 1 });
    extractActionItems.mockResolvedValue({
      actionItems: [
        {
          suggestedTitle: 'Follow up',
          description: null,
          assigneeId: null,
          deadline: null,
          priority: 'MEDIUM',
          category: 'follow-up'
        }
      ]
    });
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    const items = await extractMeetingActions('meeting-id');

    expect(items).toHaveLength(1);
    expect(tx.actionItem.create.mock.calls[0][0].data).toMatchObject({
      teamId: 'team-id',
      meetingId: 'meeting-id',
      status: 'PENDING',
      suggestedTitle: 'Follow up'
    });
    expect(tx.meeting.update.mock.calls[0][0].data.metadata.ai.extractedTranscriptVersion).toBe(3);
  });

  it('returns previously extracted results without processing the same transcript again', async () => {
    prisma.meeting.findUnique.mockResolvedValue({
      id: 'meeting-id',
      teamId: 'team-id',
      createdById: 'creator-id',
      processingStatus: 'COMPLETED',
      metadata: { ai: { extractedTranscriptVersion: 3 } }
    });
    prisma.transcript.findFirst.mockResolvedValue({
      id: 'transcript-id',
      version: 3,
      content: 'Transcript',
      language: 'en'
    });
    prisma.actionItem.findMany.mockResolvedValue([{ id: 'existing-item' }]);

    await expect(extractMeetingActions('meeting-id')).resolves.toEqual([
      { id: 'existing-item' }
    ]);
    expect(extractActionItems).not.toHaveBeenCalled();
  });

  it('requires an approved action item and records converted task atomically', async () => {
    const tx = {
      actionItem: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'action-item-id',
          teamId: 'team-id',
          meetingId: 'meeting-id',
          suggestedTitle: 'Follow up',
          description: 'Review release',
          assigneeId: null,
          deadline: null,
          priority: 'HIGH',
          category: 'release',
          status: 'APPROVED',
          convertedTaskId: null,
          meeting: { projectId: 'project-id' }
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 })
      },
      teamMember: { findUnique: vi.fn() },
      task: {
        aggregate: vi.fn().mockResolvedValue({ _count: { _all: 4 } }),
        create: vi.fn().mockResolvedValue({
          id: 'task-id',
          title: 'Follow up',
          position: 4,
          status: 'TODO'
        })
      }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    const task = await convertActionItemToTask('action-item-id', 'manager-id');

    expect(task.id).toBe('task-id');
    expect(tx.task.create.mock.calls[0][0].data).toMatchObject({
      teamId: 'team-id',
      projectId: 'project-id',
      createdById: 'manager-id',
      status: 'TODO',
      position: 4
    });
    expect(tx.actionItem.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'action-item-id', status: 'APPROVED', convertedTaskId: null },
      data: { status: 'CONVERTED', convertedTaskId: 'task-id' }
    });
  });

  it('rejects conversion for pending action items without creating a task', async () => {
    const tx = {
      actionItem: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'action-item-id',
          status: 'PENDING',
          convertedTaskId: null
        }),
        updateMany: vi.fn()
      },
      task: { create: vi.fn() }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    await expect(convertActionItemToTask('action-item-id', 'manager-id')).rejects.toMatchObject({
      statusCode: 409
    });
    expect(tx.task.create).not.toHaveBeenCalled();
  });

  it('prevents approving an action item twice', async () => {
    prisma.actionItem.updateMany.mockResolvedValue({ count: 0 });

    await expect(approveActionItem('action-item-id')).rejects.toMatchObject({
      statusCode: 409
    });
  });
});
