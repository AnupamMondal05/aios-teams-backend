import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as notificationsService from './notifications.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await notificationsService.listNotifications(
    req.auth.userId,
    req.validated.query
  );
  res.status(200).json(new ApiResponse('Notifications retrieved', result));
});

export const unreadCount = asyncHandler(async (req, res) => {
  const result = await notificationsService.getUnreadCount(req.auth.userId);
  res.status(200).json(new ApiResponse('Unread notification count retrieved', result));
});

export const markRead = asyncHandler(async (req, res) => {
  const notification = await notificationsService.markNotificationRead(
    req.auth.userId,
    req.validated.params.notificationId
  );
  res.status(200).json(new ApiResponse('Notification marked as read', { notification }));
});

export const markAllRead = asyncHandler(async (req, res) => {
  const result = await notificationsService.markAllNotificationsRead(req.auth.userId);
  res.status(200).json(new ApiResponse('Notifications marked as read', result));
});

export const remove = asyncHandler(async (req, res) => {
  await notificationsService.deleteNotification(
    req.auth.userId,
    req.validated.params.notificationId
  );
  res.status(200).json(new ApiResponse('Notification deleted'));
});
