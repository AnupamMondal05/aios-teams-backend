import { Prisma } from '@prisma/client';
import { prisma } from '../../../config/database.js';
import { ApiError } from '../../../utils/ApiError.js';
import { createTaskAssignedNotification } from '../../../services/notification.service.js';
import { extractActionItems } from '../../../integrations/ai-workflow.client.js';
import { parseActionItemsResponse } from './workflow-intelligence.validation.js';
import { getLatestTranscript } from '../../transcripts/transcripts.service.js';
import {
  getAiMetadata,
  loadMeeting,
  persistAiMetadata,
  withMeetingProcessing
} from '../meeting-intelligence/meeting-intelligence.service.js';

const serializableOptions = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

const actionItemSelect = {
  id: true,
  teamId: true,
  meetingId: true,
  suggestedTitle: true,
  description: true,
  assigneeId: true,
  deadline: true,
  priority: true,
  category: true,
  confidence: true,
  status: true,
  convertedTaskId: true,
  createdAt: true,
  updatedAt: true,
  assignee: { select: { id: true, name: true, email: true } }
};

export async function extractMeetingActions(meetingId) {
  const [meeting, transcript] = await Promise.all([
    loadMeeting(meetingId),
    getLatestTranscript(meetingId)
  ]);
  if (!transcript) {
    throw new ApiError(400, 'Submit or transcribe a meeting transcript first');
  }

  const aiMetadata = getAiMetadata(meeting.metadata);
  if (
    meeting.processingStatus === 'COMPLETED' &&
    aiMetadata.extractedTranscriptVersion === transcript.version
  ) {
    return prisma.actionItem.findMany({
      where: { meetingId },
      orderBy: { createdAt: 'asc' },
      select: actionItemSelect
    });
  }

  return withMeetingProcessing(meetingId, async () => {
    const response = parseActionItemsResponse(
      await extractActionItems(
        {
          meetingId,
          transcript: transcript.content,
          language: transcript.language
        },
        `meeting:${meetingId}:actions:${transcript.version}`
      )
    );

    return prisma.$transaction(async (tx) => {
      const assigneeIds = [...new Set(
        response.actionItems.map((item) => item.assigneeId).filter(Boolean)
      )];
      if (assigneeIds.length > 0) {
        const memberships = await tx.teamMember.findMany({
          where: { teamId: meeting.teamId, userId: { in: assigneeIds } },
          select: { userId: true }
        });
        if (memberships.length !== assigneeIds.length) {
          throw new ApiError(502, 'Workflow AI suggested an assignee outside the meeting team');
        }
      }

      const createdItems = [];
      for (const item of response.actionItems) {
        createdItems.push(
          await tx.actionItem.create({
            data: {
              teamId: meeting.teamId,
              meetingId,
              suggestedTitle: item.suggestedTitle,
              description: item.description,
              assigneeId: item.assigneeId,
              deadline: item.deadline,
              priority: item.priority,
              category: item.category,
              confidence: item.confidence,
              status: 'PENDING'
            },
            select: actionItemSelect
          })
        );
      }

      await persistAiMetadata(tx, meetingId, {
        extractedTranscriptVersion: transcript.version
      });
      return createdItems;
    }, serializableOptions);
  });
}

export async function listMeetingActionItems(meetingId) {
  return prisma.actionItem.findMany({
    where: { meetingId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: actionItemSelect
  });
}

export async function listActionItems(userId, filters) {
  const memberships = await prisma.teamMember.findMany({
    where: { userId, ...(filters.teamId ? { teamId: filters.teamId } : {}) },
    select: { teamId: true }
  });
  const teamIds = memberships.map(({ teamId }) => teamId);
  if (filters.teamId && teamIds.length === 0) throw new ApiError(404, 'Team not found');
  if (filters.meetingId) {
    const meeting = await prisma.meeting.findFirst({
      where: { id: filters.meetingId, teamId: { in: teamIds } },
      select: { id: true }
    });
    if (!meeting) throw new ApiError(404, 'Meeting not found');
  }
  if (filters.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: filters.projectId, teamId: { in: teamIds } },
      select: { id: true }
    });
    if (!project) throw new ApiError(404, 'Project not found');
  }
  const where = {
    teamId: { in: teamIds },
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.meetingId ? { meetingId: filters.meetingId } : {}),
    ...(filters.projectId ? { meeting: { projectId: filters.projectId } } : {})
  };
  const [items, total] = await prisma.$transaction([
    prisma.actionItem.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      select: actionItemSelect
    }),
    prisma.actionItem.count({ where })
  ]);
  const meta = {
    page: filters.page,
    limit: filters.limit,
    total,
    totalPages: Math.ceil(total / filters.limit)
  };
  return { items, meta, actionItems: items, pagination: meta };
}

export async function updatePendingActionItem(actionItemId, data) {
  const existing = await prisma.actionItem.findUnique({
    where: { id: actionItemId },
    select: { id: true, teamId: true, status: true }
  });
  if (!existing) throw new ApiError(404, 'Action item not found');
  if (existing.status !== 'PENDING') {
    throw new ApiError(409, 'Only pending action items can be edited');
  }
  if (Object.hasOwn(data, 'assigneeId') && data.assigneeId) {
    const membership = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: existing.teamId, userId: data.assigneeId } },
      select: { id: true }
    });
    if (!membership) throw new ApiError(400, 'Assignee must be a member of the meeting team');
  }
  const updateData = {
    ...data,
    ...(Object.hasOwn(data, 'title') ? { suggestedTitle: data.title } : {})
  };
  delete updateData.title;
  const changed = await prisma.actionItem.updateMany({
    where: { id: actionItemId, status: 'PENDING' },
    data: updateData
  });
  if (changed.count !== 1) throw new ApiError(409, 'Only pending action items can be edited');
  return prisma.actionItem.findUnique({ where: { id: actionItemId }, select: actionItemSelect });
}

async function updatePendingActionItemStatus(actionItemId, status) {
  const updated = await prisma.actionItem.updateMany({
    where: { id: actionItemId, status: 'PENDING', convertedTaskId: null },
    data: { status }
  });
  if (updated.count !== 1) {
    throw new ApiError(409, 'Only pending action items can be approved or rejected');
  }
  return prisma.actionItem.findUnique({
    where: { id: actionItemId },
    select: actionItemSelect
  });
}

export async function approveActionItem(actionItemId) {
  return updatePendingActionItemStatus(actionItemId, 'APPROVED');
}

export async function rejectActionItem(actionItemId) {
  return updatePendingActionItemStatus(actionItemId, 'REJECTED');
}

export async function convertActionItemToTask(actionItemId, userId) {
  try {
    return await prisma.$transaction(async (tx) => {
      const actionItem = await tx.actionItem.findUnique({
        where: { id: actionItemId },
        select: {
          id: true,
          teamId: true,
          meetingId: true,
          suggestedTitle: true,
          description: true,
          assigneeId: true,
          deadline: true,
          priority: true,
          category: true,
          status: true,
          convertedTaskId: true,
          meeting: { select: { projectId: true } }
        }
      });
      if (!actionItem) {
        throw new ApiError(404, 'Action item not found');
      }
      if (actionItem.status === 'CONVERTED' && actionItem.convertedTaskId) {
        throw new ApiError(409, 'Action item has already been converted');
      }
      if (actionItem.status !== 'APPROVED') {
        throw new ApiError(409, 'Only approved action items can be converted to tasks');
      }

      if (actionItem.assigneeId) {
        const membership = await tx.teamMember.findUnique({
          where: {
            teamId_userId: {
              teamId: actionItem.teamId,
              userId: actionItem.assigneeId
            }
          },
          select: { id: true }
        });
        if (!membership) {
          throw new ApiError(400, 'Action item assignee is no longer a member of the team');
        }
      }

      const position = await tx.task.aggregate({
        where: { projectId: actionItem.meeting.projectId, status: 'TODO' },
        _count: { _all: true }
      });
      const task = await tx.task.create({
        data: {
          teamId: actionItem.teamId,
          projectId: actionItem.meeting.projectId,
          title: actionItem.suggestedTitle,
          description: actionItem.description,
          assigneeId: actionItem.assigneeId,
          createdById: userId,
          priority: actionItem.priority,
          dueDate: actionItem.deadline,
          category: actionItem.category,
          status: 'TODO',
          position: position._count._all
        },
        select: {
          id: true,
          teamId: true,
          projectId: true,
          title: true,
          description: true,
          assigneeId: true,
          createdById: true,
          status: true,
          priority: true,
          dueDate: true,
          category: true,
          position: true,
          createdAt: true,
          updatedAt: true
        }
      });

      const claimed = await tx.actionItem.updateMany({
        where: {
          id: actionItem.id,
          status: 'APPROVED',
          convertedTaskId: null
        },
        data: { status: 'CONVERTED', convertedTaskId: task.id }
      });
      if (claimed.count !== 1) {
        throw new ApiError(409, 'Action item has already been converted');
      }

      if (task.assigneeId) {
        await createTaskAssignedNotification(
          {
            userId: task.assigneeId,
            taskId: task.id,
            taskTitle: task.title,
            projectId: task.projectId
          },
          tx
        );
      }

      return task;
    }, serializableOptions);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error?.code === 'P2034' || error?.code === 'P2002') {
      throw new ApiError(409, 'Action item conversion raced with another request');
    }
    throw error;
  }
}
