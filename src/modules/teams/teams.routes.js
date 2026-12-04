import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import {
  requireTeamMember,
  requireTeamRole
} from '../../middleware/team-authorization.js';
import { validate } from '../../middleware/validate.js';
import * as teamsController from './teams.controller.js';
import {
  createInvitationSchema,
  createTeamSchema,
  invitationParamsSchema,
  invitationActionSchema,
  memberParamsSchema,
  teamInvitationParamsSchema,
  teamIdParamsSchema,
  updateMemberRoleSchema,
  updateTeamSchema
} from './teams.validation.js';

export const teamsRouter = Router();

teamsRouter.post('/teams', authenticate, validate(createTeamSchema), teamsController.createTeam);
teamsRouter.get('/teams', authenticate, teamsController.listTeams);
teamsRouter.post(
  '/teams/:teamId/invitations/accept',
  authenticate,
  validate(teamIdParamsSchema, 'params'),
  validate(invitationActionSchema),
  teamsController.respondToInvitation
);
teamsRouter.get(
  '/invitations/me',
  authenticate,
  teamsController.listMyInvitations
);
teamsRouter.post(
  '/invitations/:invitationId/accept',
  authenticate,
  validate(invitationParamsSchema, 'params'),
  teamsController.respondToInvitationById
);
teamsRouter.post(
  '/invitations/:invitationId/reject',
  authenticate,
  validate(invitationParamsSchema, 'params'),
  teamsController.respondToInvitationById
);
teamsRouter.use(
  '/teams/:teamId',
  authenticate,
  validate(teamIdParamsSchema, 'params'),
  requireTeamMember
);
teamsRouter.get('/teams/:teamId', teamsController.getTeam);
teamsRouter.patch(
  '/teams/:teamId',
  requireTeamRole('ADMIN'),
  validate(updateTeamSchema),
  teamsController.updateTeam
);
teamsRouter.delete('/teams/:teamId', requireTeamRole('ADMIN'), teamsController.deleteTeam);
teamsRouter.get('/teams/:teamId/members', teamsController.listMembers);
teamsRouter.post(
  '/teams/:teamId/invitations',
  requireTeamRole('ADMIN', 'MANAGER'),
  validate(createInvitationSchema),
  teamsController.createInvitation
);
teamsRouter.get(
  '/teams/:teamId/invitations',
  requireTeamRole('ADMIN', 'MANAGER'),
  teamsController.listTeamInvitations
);
teamsRouter.delete(
  '/teams/:teamId/invitations/:invitationId',
  validate(teamInvitationParamsSchema, 'params'),
  requireTeamRole('ADMIN', 'MANAGER'),
  teamsController.revokeInvitation
);
teamsRouter.delete(
  '/teams/:teamId/members/:userId',
  validate(memberParamsSchema, 'params'),
  requireTeamRole('ADMIN', 'MANAGER'),
  teamsController.removeMember
);
teamsRouter.patch(
  '/teams/:teamId/members/:userId/role',
  validate(memberParamsSchema, 'params'),
  requireTeamRole('ADMIN', 'MANAGER'),
  validate(updateMemberRoleSchema),
  teamsController.updateMemberRole
);
