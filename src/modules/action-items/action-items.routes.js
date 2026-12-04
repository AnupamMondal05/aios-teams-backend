import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import {
  requireActionItemMember,
  requireMeetingManager
} from '../../middleware/meeting-authorization.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './action-items.controller.js';
import {
  actionItemListQuerySchema,
  actionItemParamsSchema,
  updateActionItemSchema
} from './action-items.validation.js';

export const actionItemsRouter = Router();

actionItemsRouter.get(
  '/action-items',
  authenticate,
  validate(actionItemListQuerySchema, 'query'),
  controller.list
);
actionItemsRouter.use(
  '/action-items/:actionItemId',
  authenticate,
  validate(actionItemParamsSchema, 'params'),
  requireActionItemMember,
  requireMeetingManager()
);
actionItemsRouter.patch(
  '/action-items/:actionItemId',
  validate(updateActionItemSchema),
  controller.update
);
actionItemsRouter.post('/action-items/:actionItemId/approve', controller.approve);
actionItemsRouter.post('/action-items/:actionItemId/reject', controller.reject);
actionItemsRouter.post('/action-items/:actionItemId/convert-to-task', controller.convertToTask);
