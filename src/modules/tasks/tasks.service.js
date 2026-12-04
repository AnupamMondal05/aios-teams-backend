import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  createTaskAssignedNotification
} from '../../services/notification.service.js';
import { recordActivity } from '../../services/audit.service.js';

const taskSelect = {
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
};

const taskWithRelationsSelect = {
  ...taskSelect,
  assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
  createdBy: { select: { id: true, name: true, email: true } },
  project: { select: { id: true, name: true } },
  team: { select: { id: true, name: true } }
};

const roleCanManageAll = (role) => role === 'ADMIN' || role === 'MANAGER';
const serializableOptions = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  timeout: 15_000
};

function mapWriteError(error) {
  if (error?.code === 'P2034') {
    throw new ApiError(409, 'The task changed concurrently; retry the request');
  }
  if (error?.code === 'P2025') {
    throw new ApiError(404, 'Task not found');
  }
  throw error;
}

async function loadTaskForActor(db, taskId, userId) {
  const task = await db.task.findUnique({
    where: { id: taskId },
    select: taskSelect
  });
  if (!task) {
    throw new ApiError(404, 'Task not found');
  }

  const membership = await db.teamMember.findUnique({
    where: { teamId_userId: { teamId: task.teamId, userId } },
    select: { role: true }
  });
  if (!membership) {
    throw new ApiError(404, 'Task not found');
  }

  return { task, membership };
}

function assertCanEditTask(task, membership, userId) {
  if (
    !roleCanManageAll(membership.role) &&
    task.assigneeId !== userId &&
    task.createdById !== userId
  ) {
    throw new ApiError(403, 'You can only manage tasks assigned to or created by you');
  }
}

async function assertAssigneeBelongsToTeam(db, teamId, assigneeId) {
  if (!assigneeId) {
    return;
  }

  const membership = await db.teamMember.findUnique({
    where: { teamId_userId: { teamId, userId: assigneeId } },
    select: { id: true }
  });
  if (!membership) {
    throw new ApiError(400, 'Assignee must be a member of the project team');
  }
}

async function nextPosition(db, projectId, status) {
  const aggregate = await db.task.aggregate({
    where: { projectId, status },
    _count: { _all: true }
  });
  return aggregate._count._all;
}

async function reindexColumn(tx, projectId, status) {
  const tasks = await tx.task.findMany({
    where: { projectId, status },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true }
  });

  for (const [position, task] of tasks.entries()) {
    await tx.task.update({ where: { id: task.id }, data: { position } });
  }
}

export async function createTask({ projectId, userId, data }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const project = await tx.project.findUnique({
        where: { id: projectId },
        select: { id: true, teamId: true }
      });
      if (!project) {
        throw new ApiError(404, 'Project not found');
      }

      const membership = await tx.teamMember.findUnique({
        where: { teamId_userId: { teamId: project.teamId, userId } },
        select: { id: true }
      });
      if (!membership) {
        throw new ApiError(404, 'Project not found');
      }

      await assertAssigneeBelongsToTeam(tx, project.teamId, data.assigneeId);
      const position = await nextPosition(tx, project.id, 'TODO');
      const task = await tx.task.create({
        data: {
          ...data,
          teamId: project.teamId,
          projectId: project.id,
          createdById: userId,
          status: 'TODO',
          position
        },
        select: taskWithRelationsSelect
      });

      await recordActivity(
        {
          actorUserId: userId,
          teamId: project.teamId,
          action: 'task.created',
          resourceType: 'task',
          resourceId: task.id,
          summary: `Created task "${task.title}"`,
          metadata: { projectId: project.id }
        },
        tx
      );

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
    mapWriteError(error);
  }
}

function buildTaskWhere({ userId, filters, projectId }) {
  const where = {
    team: { members: { some: { userId } } },
    ...(filters.teamId ? { teamId: filters.teamId } : {}),
    ...(projectId ? { projectId } : {}),
    ...(!projectId && filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.assigneeId ? { assigneeId: filters.assigneeId } : {}),
    ...(filters.priority ? { priority: filters.priority } : {}),
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: 'insensitive' } },
            { description: { contains: filters.search, mode: 'insensitive' } }
          ]
        }
      : {})
  };

  const conditions = [];
  if (filters.status) conditions.push({ status: filters.status });
  if (filters.pending) conditions.push({ status: { in: ['TODO', 'IN_PROGRESS'] } });
  if (filters.completed) conditions.push({ status: 'COMPLETED' });
  if (filters.dueFrom || filters.dueTo) {
    conditions.push({
      dueDate: {
        ...(filters.dueFrom ? { gte: filters.dueFrom } : {}),
        ...(filters.dueTo ? { lte: filters.dueTo } : {})
      }
    });
  }
  const now = new Date();
  if (filters.overdue) {
    conditions.push({ dueDate: { lt: now } }, { status: { not: 'COMPLETED' } });
  } else if (filters.upcoming) {
    conditions.push(
      {
        dueDate: {
          gte: now,
          lte: new Date(now.getTime() + filters.upcomingDays * 24 * 60 * 60 * 1000)
        }
      },
      { status: { not: 'COMPLETED' } }
    );
  }
  if (conditions.length > 0) {
    where.AND = conditions;
  }

  return where;
}

export async function listTasks({ userId, filters, projectId }) {
  if (!projectId && filters.teamId) {
    const membership = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: filters.teamId, userId } },
      select: { id: true }
    });
    if (!membership) throw new ApiError(404, 'Team not found');
  }
  if (!projectId && filters.projectId) {
    const project = await prisma.project.findUnique({
      where: { id: filters.projectId },
      select: { id: true, teamId: true }
    });
    if (!project || (filters.teamId && project.teamId !== filters.teamId)) {
      throw new ApiError(404, 'Project not found');
    }
    const membership = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: project.teamId, userId } },
      select: { id: true }
    });
    if (!membership) throw new ApiError(404, 'Project not found');
  }
  const where = buildTaskWhere({ userId, filters, projectId });
  const [tasks, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      orderBy: [
        { [filters.sortBy]: filters.sortOrder },
        { id: 'asc' }
      ],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      select: taskWithRelationsSelect
    }),
    prisma.task.count({ where })
  ]);

  return {
    items: tasks,
    meta: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit)
    },
    tasks,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit)
    }
  };
}

export async function getTask(taskId, userId) {
  const { task } = await loadTaskForActor(prisma, taskId, userId);
  return prisma.task.findUnique({
    where: { id: task.id },
    select: taskWithRelationsSelect
  });
}

export async function updateTask(taskId, userId, data) {
  try {
    return await prisma.$transaction(async (tx) => {
      const { task, membership } = await loadTaskForActor(tx, taskId, userId);
      assertCanEditTask(task, membership, userId);

      if (Object.hasOwn(data, 'assigneeId')) {
        await assertAssigneeBelongsToTeam(tx, task.teamId, data.assigneeId);
      }

      const updated = await tx.task.update({
        where: { id: taskId },
        data,
        select: taskWithRelationsSelect
      });

      if (updated.assigneeId && updated.assigneeId !== task.assigneeId) {
        await createTaskAssignedNotification(
          {
            userId: updated.assigneeId,
            taskId: updated.id,
            taskTitle: updated.title,
            projectId: updated.projectId
          },
          tx
        );
      }

      await recordActivity(
        {
          actorUserId: userId,
          teamId: task.teamId,
          action: 'task.updated',
          resourceType: 'task',
          resourceId: task.id,
          summary: `Updated task "${updated.title}"`,
          metadata: { projectId: task.projectId }
        },
        tx
      );

      return updated;
    }, serializableOptions);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    mapWriteError(error);
  }
}

export async function deleteTask(taskId, userId) {
  try {
    await prisma.$transaction(async (tx) => {
      const { task, membership } = await loadTaskForActor(tx, taskId, userId);
      assertCanEditTask(task, membership, userId);

      await recordActivity(
        {
          actorUserId: userId,
          teamId: task.teamId,
          action: 'task.deleted',
          resourceType: 'task',
          resourceId: task.id,
          summary: `Deleted task "${task.title}"`,
          metadata: { projectId: task.projectId }
        },
        tx
      );
      await tx.task.delete({ where: { id: taskId } });
      await reindexColumn(tx, task.projectId, task.status);
    }, serializableOptions);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    mapWriteError(error);
  }
}

export async function updateTaskStatus(taskId, userId, status) {
  try {
    return await prisma.$transaction(async (tx) => {
      const { task, membership } = await loadTaskForActor(tx, taskId, userId);
      assertCanEditTask(task, membership, userId);
      if (task.status === status) {
        return tx.task.findUnique({ where: { id: taskId }, select: taskWithRelationsSelect });
      }

      const position = await nextPosition(tx, task.projectId, status);
      const updated = await tx.task.update({
        where: { id: taskId },
        data: { status, position },
        select: taskWithRelationsSelect
      });
      await reindexColumn(tx, task.projectId, task.status);
      await recordActivity(
        {
          actorUserId: userId,
          teamId: task.teamId,
          action: 'task.status_changed',
          resourceType: 'task',
          resourceId: task.id,
          summary: `Moved task "${updated.title}" to ${status}`,
          metadata: { projectId: task.projectId, status }
        },
        tx
      );
      return updated;
    }, serializableOptions);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    mapWriteError(error);
  }
}

export async function updateTaskPosition(taskId, userId, requestedPosition, requestedStatus) {
  try {
    return await prisma.$transaction(async (tx) => {
      const { task, membership } = await loadTaskForActor(tx, taskId, userId);
      assertCanEditTask(task, membership, userId);

      const targetStatus = requestedStatus ?? task.status;
      if (targetStatus !== task.status) {
        const targetPosition = await nextPosition(tx, task.projectId, targetStatus);
        await tx.task.update({
          where: { id: taskId },
          data: { status: targetStatus, position: targetPosition }
        });
        await reindexColumn(tx, task.projectId, task.status);
      }

      const column = await tx.task.findMany({
        where: { projectId: task.projectId, status: targetStatus, id: { not: taskId } },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true }
      });
      const insertionIndex = Math.min(requestedPosition, column.length);
      column.splice(insertionIndex, 0, { id: taskId });

      for (const [position, columnTask] of column.entries()) {
        await tx.task.update({
          where: { id: columnTask.id },
          data: { position }
        });
      }

      const updated = await tx.task.findUnique({
        where: { id: taskId },
        select: taskWithRelationsSelect
      });
      await recordActivity(
        {
          actorUserId: userId,
          teamId: task.teamId,
          action: 'task.reordered',
          resourceType: 'task',
          resourceId: task.id,
          summary: targetStatus === task.status
            ? `Reordered task "${updated.title}"`
            : `Moved task "${updated.title}" to ${targetStatus}`,
          metadata: { projectId: task.projectId, position: updated.position, status: targetStatus }
        },
        tx
      );
      return updated;
    }, serializableOptions);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    mapWriteError(error);
  }
}
