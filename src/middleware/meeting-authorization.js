import { prisma } from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const requireMeetingMember = asyncHandler(async (req, _res, next) => {
  const meeting = await prisma.meeting.findUnique({
    where: { id: req.params.meetingId },
    select: {
      id: true,
      teamId: true,
      projectId: true,
      createdById: true,
      status: true,
      storagePath: true,
      processingStatus: true
    }
  });
  if (!meeting) {
    throw new ApiError(404, 'Meeting not found');
  }

  const membership = await prisma.teamMember.findUnique({
    where: { teamId_userId: { teamId: meeting.teamId, userId: req.auth.userId } },
    select: { role: true }
  });
  if (!membership) {
    throw new ApiError(404, 'Meeting not found');
  }

  req.meeting = meeting;
  req.teamId = meeting.teamId;
  req.teamMembership = membership;
  next();
});

export const requireActionItemMember = asyncHandler(async (req, _res, next) => {
  const actionItem = await prisma.actionItem.findUnique({
    where: { id: req.params.actionItemId },
    select: {
      id: true,
      teamId: true,
      meetingId: true,
      status: true,
      convertedTaskId: true
    }
  });
  if (!actionItem) {
    throw new ApiError(404, 'Action item not found');
  }

  const membership = await prisma.teamMember.findUnique({
    where: { teamId_userId: { teamId: actionItem.teamId, userId: req.auth.userId } },
    select: { role: true }
  });
  if (!membership) {
    throw new ApiError(404, 'Action item not found');
  }

  req.actionItem = actionItem;
  req.teamId = actionItem.teamId;
  req.teamMembership = membership;
  next();
});

export function requireMeetingManager() {
  return (req, _res, next) => {
    if (!req.teamMembership || !['ADMIN', 'MANAGER'].includes(req.teamMembership.role)) {
      next(new ApiError(403, 'Only team admins and managers can manage this meeting data'));
      return;
    }
    next();
  };
}

export function requireMeetingEditor() {
  return (req, _res, next) => {
    if (
      req.teamMembership?.role === 'ADMIN' ||
      req.teamMembership?.role === 'MANAGER' ||
      req.meeting?.createdById === req.auth.userId
    ) {
      next();
      return;
    }
    next(new ApiError(403, 'Only the meeting creator or a team admin/manager can edit this meeting'));
  };
}
