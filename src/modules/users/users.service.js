import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';

const DEFAULT_NOTIFICATION_PREFERENCES = {
  emailOnAssignment: false,
  emailOnDeadline: false,
  emailOnMeetingSummary: false,
  emailOnInvitation: false
};

export async function getCurrentUser(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      createdAt: true,
      updatedAt: true
    }
  });

  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  return user;
}

export async function updateProfile(userId, data) {
  try {
    const user = await prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        createdAt: true,
        updatedAt: true
      }
    });

    return user;
  } catch (error) {
    if (error?.code === 'P2025') {
      throw new ApiError(404, 'User not found');
    }
    throw error;
  }
}

export async function getNotificationPreferences(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { notificationPreferences: true }
  });
  if (!user) throw new ApiError(404, 'User not found');
  return { ...DEFAULT_NOTIFICATION_PREFERENCES, ...user.notificationPreferences };
}

export async function updateNotificationPreferences(userId, preferences) {
  try {
    const user = await prisma.user.update({
      where: { id: userId },
      data: { notificationPreferences: preferences },
      select: { notificationPreferences: true }
    });
    return user.notificationPreferences;
  } catch (error) {
    if (error?.code === 'P2025') throw new ApiError(404, 'User not found');
    throw error;
  }
}

export async function getUserById(requesterId, targetId) {
  const user = await prisma.user.findFirst({
    where: {
      id: targetId,
      OR: [
        { id: requesterId },
        {
          memberships: {
            some: {
              team: {
                members: { some: { userId: requesterId } }
              }
            }
          }
        }
      ]
    },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      createdAt: true,
      updatedAt: true
    }
  });

  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  return user;
}

export async function getMyTeams(userId) {
  const memberships = await prisma.teamMember.findMany({
    where: { userId },
    orderBy: { joinedAt: 'desc' },
    take: 100,
    select: {
      role: true,
      joinedAt: true,
      team: {
        select: {
          id: true,
          name: true,
          description: true,
          createdAt: true,
          updatedAt: true
        }
      }
    }
  });

  return memberships.map(({ role, joinedAt, team }) => ({ ...team, role, joinedAt }));
}

export async function getMyAssignedTasks(userId) {
  return prisma.task.findMany({
    where: { assigneeId: userId },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    take: 100,
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      priority: true,
      dueDate: true,
      category: true,
      position: true,
      createdAt: true,
      updatedAt: true,
      project: { select: { id: true, name: true } },
      team: { select: { id: true, name: true } }
    }
  });
}
