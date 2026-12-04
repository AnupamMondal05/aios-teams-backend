import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordActivity } from '../../services/audit.service.js';

const projectSelect = {
  id: true,
  teamId: true,
  name: true,
  description: true,
  status: true,
  startDate: true,
  dueDate: true,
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
  const projects = await prisma.project.findMany({
    where: { teamId },
    orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
    select: {
      ...projectSelect,
      team: { select: { _count: { select: { members: true } } } },
      _count: { select: { tasks: true, meetings: true } }
    }
  });
  return addProjectMetrics(projects);
}

export async function getProject(projectId) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      ...projectSelect,
      team: { select: { _count: { select: { members: true } } } },
      _count: { select: { tasks: true, meetings: true } }
    }
  });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }
  return (await addProjectMetrics([project]))[0];
}

async function addProjectMetrics(projects) {
  if (!projects.length) return [];
  const grouped = await prisma.task.groupBy({
    by: ['projectId', 'status'],
    where: { projectId: { in: projects.map(({ id }) => id) } },
    _count: { _all: true }
  });
  const totals = new Map();
  for (const { projectId, status, _count } of grouped) {
    const item = totals.get(projectId) ?? { total: 0, completed: 0 };
    item.total += _count._all;
    if (status === 'COMPLETED') item.completed += _count._all;
    totals.set(projectId, item);
  }
  return projects.map(({ team, _count, ...project }) => {
    const progress = totals.get(project.id) ?? { total: 0, completed: 0 };
    return {
      ...project,
      taskCount: _count.tasks,
      meetingCount: _count.meetings,
      memberCount: team._count.members,
      progress: {
        ...progress,
        percentComplete: progress.total === 0
          ? 0
          : Math.round((progress.completed / progress.total) * 100)
      }
    };
  });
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
