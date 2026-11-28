import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import {
  requireProjectMember,
  requireTeamMember,
  requireTeamRole
} from '../../middleware/team-authorization.js';
import { validate } from '../../middleware/validate.js';
import * as projectsController from './projects.controller.js';
import {
  createProjectSchema,
  projectParamsSchema,
  teamProjectParamsSchema,
  updateProjectSchema
} from './projects.validation.js';

export const projectsRouter = Router();

projectsRouter.get(
  '/teams/:teamId/projects',
  authenticate,
  validate(teamProjectParamsSchema, 'params'),
  requireTeamMember,
  projectsController.listProjects
);
projectsRouter.post(
  '/teams/:teamId/projects',
  authenticate,
  validate(teamProjectParamsSchema, 'params'),
  requireTeamMember,
  requireTeamRole('ADMIN', 'MANAGER'),
  validate(createProjectSchema),
  projectsController.createProject
);
projectsRouter.use(
  '/projects/:projectId',
  authenticate,
  validate(projectParamsSchema, 'params'),
  requireProjectMember
);
projectsRouter.get('/projects/:projectId', projectsController.getProject);
projectsRouter.patch(
  '/projects/:projectId',
  requireTeamRole('ADMIN', 'MANAGER'),
  validate(updateProjectSchema),
  projectsController.updateProject
);
projectsRouter.delete(
  '/projects/:projectId',
  requireTeamRole('ADMIN', 'MANAGER'),
  projectsController.deleteProject
);
projectsRouter.get('/projects/:projectId/progress', projectsController.getProjectProgress);
