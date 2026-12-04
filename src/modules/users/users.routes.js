import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { changePassword } from '../auth/auth.controller.js';
import { changePasswordSchema } from '../auth/auth.validation.js';
import * as usersController from './users.controller.js';
import {
  notificationPreferencesSchema,
  updateProfileSchema,
  userIdParamsSchema
} from './users.validation.js';

export const usersRouter = Router();

usersRouter.use(authenticate);
usersRouter.get('/me', usersController.getMe);
usersRouter.patch('/me', validate(updateProfileSchema), usersController.updateMe);
usersRouter.get('/me/preferences', usersController.getPreferences);
usersRouter.patch(
  '/me/preferences',
  validate(notificationPreferencesSchema),
  usersController.updatePreferences
);
usersRouter.patch('/change-password', validate(changePasswordSchema), changePassword);
usersRouter.get('/me/teams', usersController.getMyTeams);
usersRouter.get('/me/tasks', usersController.getMyAssignedTasks);
usersRouter.get('/:id', validate(userIdParamsSchema, 'params'), usersController.getUser);
