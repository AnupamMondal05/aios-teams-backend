import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import {
  requireActionItemMember,
  requireMeetingManager
} from '../../middleware/meeting-authorization.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './action-items.controller.js';
import { actionItemParamsSchema } from './action-items.validation.js';

export const actionItemsRouter = Router();

actionItemsRouter.use(
  '/action-items/:actionItemId',
  authenticate,
  validate(actionItemParamsSchema, 'params'),
  requireActionItemMember,
  requireMeetingManager()
);
actionItemsRouter.post('/action-items/:actionItemId/approve', controller.approve);
actionItemsRouter.post('/action-items/:actionItemId/reject', controller.reject);
actionItemsRouter.post('/action-items/:actionItemId/convert-to-task', controller.convertToTask);
