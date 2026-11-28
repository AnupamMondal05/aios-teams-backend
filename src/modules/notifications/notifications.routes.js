import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import * as notificationsController from './notifications.controller.js';
import {
  notificationParamsSchema,
  notificationQuerySchema
} from './notifications.validation.js';

export const notificationsRouter = Router();

notificationsRouter.get(
  '/notifications',
  authenticate,
  validate(notificationQuerySchema, 'query'),
  notificationsController.list
);
notificationsRouter.get(
  '/notifications/unread-count',
  authenticate,
  notificationsController.unreadCount
);
notificationsRouter.patch(
  '/notifications/read-all',
  authenticate,
  notificationsController.markAllRead
);
notificationsRouter.patch(
  '/notifications/:notificationId/read',
  authenticate,
  validate(notificationParamsSchema, 'params'),
  notificationsController.markRead
);
notificationsRouter.delete(
  '/notifications/:notificationId',
  authenticate,
  validate(notificationParamsSchema, 'params'),
  notificationsController.remove
);
