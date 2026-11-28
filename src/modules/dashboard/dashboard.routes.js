import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './dashboard.controller.js';
import { dashboardQuerySchema } from './dashboard.validation.js';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/dashboard/overview',
  authenticate,
  validate(dashboardQuerySchema, 'query'),
  controller.overview
);
dashboardRouter.get(
  '/dashboard/tasks',
  authenticate,
  validate(dashboardQuerySchema, 'query'),
  controller.tasks
);
dashboardRouter.get(
  '/dashboard/team-productivity',
  authenticate,
  validate(dashboardQuerySchema, 'query'),
  controller.teamProductivity
);
dashboardRouter.get(
  '/dashboard/upcoming-deadlines',
  authenticate,
  validate(dashboardQuerySchema, 'query'),
  controller.upcomingDeadlines
);
dashboardRouter.get(
  '/dashboard/recent-activities',
  authenticate,
  validate(dashboardQuerySchema, 'query'),
  controller.recentActivities
);
