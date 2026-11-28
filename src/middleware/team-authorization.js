import { prisma } from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const memberSelect = {
  id: true,
  teamId: true,
  userId: true,
  role: true
};

async function findMembership(teamId, userId) {
  if (!teamId) {
    throw new ApiError(404, 'Team not found');
  }

  return prisma.teamMember.findUnique({
    where: { teamId_userId: { teamId, userId } },
    select: memberSelect
  });
}

export const requireTeamMember = asyncHandler(async (req, _res, next) => {
  const membership = await findMembership(req.params.teamId, req.auth.userId);

  if (!membership) {
    throw new ApiError(404, 'Team not found');
  }

  req.teamId = membership.teamId;
  req.teamMembership = membership;
  next();
});

export const requireProjectMember = asyncHandler(async (req, _res, next) => {
  const project = await prisma.project.findUnique({
    where: { id: req.params.projectId },
    select: { id: true, teamId: true }
  });

  if (!project) {
    throw new ApiError(404, 'Project not found');
  }

  const membership = await findMembership(project.teamId, req.auth.userId);
  if (!membership) {
    throw new ApiError(404, 'Project not found');
  }

  req.projectId = project.id;
  req.teamId = project.teamId;
  req.teamMembership = membership;
  next();
});

export const requireTaskMember = asyncHandler(async (req, _res, next) => {
  const task = await prisma.task.findUnique({
    where: { id: req.params.taskId },
    select: {
      id: true,
      teamId: true,
      projectId: true,
      assigneeId: true,
      createdById: true,
      status: true,
      position: true
    }
  });

  if (!task) {
    throw new ApiError(404, 'Task not found');
  }

  const membership = await findMembership(task.teamId, req.auth.userId);
  if (!membership) {
    throw new ApiError(404, 'Task not found');
  }

  req.task = task;
  req.teamId = task.teamId;
  req.teamMembership = membership;
  next();
});

export function requireTeamRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.teamMembership) {
      next(new ApiError(404, 'Team not found'));
      return;
    }

    if (!allowedRoles.includes(req.teamMembership.role)) {
      next(new ApiError(403, 'You do not have permission to perform this action'));
      return;
    }

    next();
  };
}

export function requireTaskPermission() {
  return (req, _res, next) => {
    const membership = req.teamMembership;
    const task = req.task;

    if (
      membership.role === 'ADMIN' ||
      membership.role === 'MANAGER' ||
      task.assigneeId === req.auth.userId ||
      task.createdById === req.auth.userId
    ) {
      next();
      return;
    }

    next(new ApiError(403, 'You can only manage tasks assigned to or created by you'));
  };
}
