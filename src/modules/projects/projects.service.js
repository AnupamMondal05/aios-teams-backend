import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordActivity } from '../../services/audit.service.js';

const projectSelect = {
  id: true,
  teamId: true,
  name: true,
  description: true,
  createdById: true,
  createdAt: true,
  updatedAt: true
};

function mapProjectError(error) {
  if (error?.code === 'P2002') {
    throw new ApiError(409, 'A project with this name already exists in the team');
  }
  if (error?.code === 'P2025') {
    throw new ApiError(404, 'Project not found');
  }
  throw error;
}

export async function createProject(teamId, createdById, data) {
  try {
    return await prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: { ...data, teamId, createdById },
        select: projectSelect
      });
      await recordActivity(
        {
          actorUserId: createdById,
          teamId,
          action: 'project.created',
          resourceType: 'project',
          resourceId: project.id,
          summary: `Created project "${project.name}"`,
          metadata: { projectId: project.id }
        },
        tx
      );
      return project;
    });
  } catch (error) {
    mapProjectError(error);
  }
}

export async function listProjects(teamId) {
  return prisma.project.findMany({
    where: { teamId },
    orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
    select: {
      ...projectSelect,
      _count: { select: { tasks: true, meetings: true } }
    }
  });
}

export async function getProject(projectId) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      ...projectSelect,
      _count: { select: { tasks: true, meetings: true } }
    }
  });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }
  return project;
}

export async function updateProject(projectId, data, actorUserId) {
  try {
    return await prisma.$transaction(async (tx) => {
      const project = await tx.project.update({
        where: { id: projectId },
        data,
        select: projectSelect
      });
      await recordActivity(
        {
          actorUserId,
          teamId: project.teamId,
          action: 'project.updated',
          resourceType: 'project',
          resourceId: project.id,
          summary: `Updated project "${project.name}"`,
          metadata: { projectId: project.id }
        },
        tx
      );
      return project;
    });
  } catch (error) {
    mapProjectError(error);
  }
}

export async function deleteProject(projectId, actorUserId) {
  try {
    await prisma.$transaction(async (tx) => {
      const project = await tx.project.findUnique({
        where: { id: projectId },
        select: { id: true, teamId: true, name: true }
      });
      if (!project) {
        throw new ApiError(404, 'Project not found');
      }
      await recordActivity(
        {
          actorUserId,
          teamId: project.teamId,
          action: 'project.deleted',
          resourceType: 'project',
          resourceId: project.id,
          summary: `Deleted project "${project.name}"`,
          metadata: { projectId: project.id }
        },
        tx
      );
      await tx.project.delete({ where: { id: projectId } });
    });
  } catch (error) {
    mapProjectError(error);
  }
}

export async function getProjectProgress(projectId) {
  const statusCounts = await prisma.task.groupBy({
    by: ['status'],
    where: { projectId },
    _count: { _all: true }
  });

  const total = statusCounts.reduce((sum, item) => sum + item._count._all, 0);
  const completed = statusCounts.find((item) => item.status === 'COMPLETED')?._count._all ?? 0;

  return {
    completed,
    total,
    percentComplete: total === 0 ? 0 : Math.round((completed / total) * 100)
  };
}
