import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';

export async function listNotifications(userId, { page, limit, unreadOnly }) {
  const where = {
    userId,
    ...(unreadOnly ? { isRead: false } : {})
  };
  const [notifications, total] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        data: true,
        isRead: true,
        createdAt: true
      }
    }),
    prisma.notification.count({ where })
  ]);
  return {
    items: notifications,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    notifications,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
  };
}

export async function getUnreadCount(userId) {
  const count = await prisma.notification.count({ where: { userId, isRead: false } });
  return { count };
}

export async function markNotificationRead(userId, notificationId) {
  const result = await prisma.notification.updateMany({
    where: { id: notificationId, userId },
    data: { isRead: true }
  });
  if (result.count !== 1) {
    throw new ApiError(404, 'Notification not found');
  }
  return prisma.notification.findUnique({
    where: { id: notificationId },
    select: { id: true, isRead: true, updatedAt: true }
  });
}

export async function markAllNotificationsRead(userId) {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true }
  });
  return { updatedCount: result.count };
}

export async function deleteNotification(userId, notificationId) {
  const result = await prisma.notification.deleteMany({
    where: { id: notificationId, userId }
  });
  if (result.count !== 1) {
    throw new ApiError(404, 'Notification not found');
  }
}
