import { prisma } from '../config/database.js';

export async function createNotification(
  { userId, type, title, message, data, dedupeKey },
  db = prisma
) {
  try {
    return await db.notification.create({
      data: {
        userId,
        type,
        title,
        message,
        ...(data === undefined ? {} : { data }),
        ...(dedupeKey === undefined ? {} : { dedupeKey })
      }
    });
  } catch (error) {
    if (error?.code === 'P2002' && dedupeKey !== undefined) {
      return null;
    }
    throw error;
  }
}

export async function createTeamInvitationNotification(
  { email, teamId, teamName, invitationId },
  db = prisma
) {
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true }
  });

  if (!user) {
    return null;
  }

  return createNotification(
    {
      userId: user.id,
      type: 'TEAM_INVITATION',
      title: `Invitation to ${teamName}`,
      message: `You have been invited to join ${teamName}.`,
      data: { teamId, invitationId }
    },
    db
  );
}

export async function createTaskAssignedNotification(
  { userId, taskId, taskTitle, projectId },
  db = prisma
) {
  return createNotification(
    {
      userId,
      type: 'TASK_ASSIGNED',
      title: 'A task was assigned to you',
      message: `You were assigned "${taskTitle}".`,
      data: { taskId, projectId }
    },
    db
  );
}

export async function createDeadlineNotification(
  { userId, taskId, taskTitle, dueDate, overdue = false },
  db = prisma
) {
  const event = overdue ? 'overdue' : 'deadline';
  return createNotification(
    {
      userId,
      type: overdue ? 'TASK_OVERDUE' : 'DEADLINE_REMINDER',
      title: overdue ? 'Task is overdue' : 'Task deadline approaching',
      message: overdue
        ? `The deadline for "${taskTitle}" has passed.`
        : `The deadline for "${taskTitle}" is approaching.`,
      data: { taskId, dueDate: dueDate.toISOString() },
      dedupeKey: `${event}:${taskId}:${dueDate.toISOString()}`
    },
    db
  );
}
