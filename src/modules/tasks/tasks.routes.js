import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import {
  requireProjectMember,
  requireTaskMember,
  requireTaskPermission
} from '../../middleware/team-authorization.js';
import { validate } from '../../middleware/validate.js';
import * as tasksController from './tasks.controller.js';
import {
  createTaskSchema,
  projectTaskParamsSchema,
  taskListQuerySchema,
  taskParamsSchema,
  updateTaskPositionSchema,
  updateTaskSchema,
  updateTaskStatusSchema
} from './tasks.validation.js';

export const tasksRouter = Router();

tasksRouter.get(
  '/tasks',
  authenticate,
  validate(taskListQuerySchema, 'query'),
  tasksController.listTasks
);
tasksRouter.get(
  '/projects/:projectId/tasks',
  authenticate,
  validate(projectTaskParamsSchema, 'params'),
  requireProjectMember,
  validate(taskListQuerySchema, 'query'),
  tasksController.listProjectTasks
);
tasksRouter.post(
  '/projects/:projectId/tasks',
  authenticate,
  validate(projectTaskParamsSchema, 'params'),
  requireProjectMember,
  validate(createTaskSchema),
  tasksController.createTask
);
tasksRouter.get(
  '/tasks/:taskId',
  authenticate,
  validate(taskParamsSchema, 'params'),
  requireTaskMember,
  tasksController.getTask
);
tasksRouter.patch(
  '/tasks/:taskId',
  authenticate,
  validate(taskParamsSchema, 'params'),
  requireTaskMember,
  requireTaskPermission(),
  validate(updateTaskSchema),
  tasksController.updateTask
);
tasksRouter.delete(
  '/tasks/:taskId',
  authenticate,
  validate(taskParamsSchema, 'params'),
  requireTaskMember,
  requireTaskPermission(),
  tasksController.deleteTask
);
tasksRouter.patch(
  '/tasks/:taskId/status',
  authenticate,
  validate(taskParamsSchema, 'params'),
  requireTaskMember,
  requireTaskPermission(),
  validate(updateTaskStatusSchema),
  tasksController.updateTaskStatus
);
tasksRouter.patch(
  '/tasks/:taskId/position',
  authenticate,
  validate(taskParamsSchema, 'params'),
  requireTaskMember,
  requireTaskPermission(),
  validate(updateTaskPositionSchema),
  tasksController.updateTaskPosition
);
