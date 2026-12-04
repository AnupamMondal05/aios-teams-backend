import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as teamsService from './teams.service.js';

export const createTeam = asyncHandler(async (req, res) => {
  const team = await teamsService.createTeam(req.auth.userId, req.validated.body);
  res.status(201).json(new ApiResponse('Team created successfully', { team }));
});

export const listTeams = asyncHandler(async (req, res) => {
  const teams = await teamsService.listTeams(req.auth.userId);
  res.status(200).json(new ApiResponse('Teams retrieved', { teams }));
});

export const getTeam = asyncHandler(async (req, res) => {
  const team = await teamsService.getTeam(req.teamId);
  res.status(200).json(new ApiResponse('Team retrieved', {
    team,
    permissions: { role: req.teamMembership.role }
  }));
});

export const updateTeam = asyncHandler(async (req, res) => {
  const team = await teamsService.updateTeam(req.teamId, req.validated.body);
  res.status(200).json(new ApiResponse('Team updated successfully', { team }));
});

export const deleteTeam = asyncHandler(async (req, res) => {
  await teamsService.deleteTeam(req.teamId);
  res.status(200).json(new ApiResponse('Team deleted successfully'));
});

export const listMembers = asyncHandler(async (req, res) => {
  const members = await teamsService.listMembers(req.teamId);
  res.status(200).json(new ApiResponse('Team members retrieved', { members }));
});

export const createInvitation = asyncHandler(async (req, res) => {
  const invitation = await teamsService.createInvitation({
    teamId: req.teamId,
    actorId: req.auth.userId,
    actorName: req.auth.user.name,
    actorRole: req.teamMembership.role,
    ...req.validated.body
  });
  res.status(201).json(new ApiResponse('Invitation created successfully', { invitation }));
});

export const respondToInvitation = asyncHandler(async (req, res) => {
  await teamsService.respondToInvitation({
    teamId: req.validated.params.teamId,
    userId: req.auth.userId,
    email: req.auth.user.email,
    ...req.validated.body
  });
  const actionMessage =
    req.validated.body.action === 'accept' ? 'accepted' : 'rejected';
  res.status(200).json(new ApiResponse(`Invitation ${actionMessage} successfully`));
});

export const listMyInvitations = asyncHandler(async (req, res) => {
  const invitations = await teamsService.listMyPendingInvitations(req.auth.user.email);
  res.status(200).json(new ApiResponse('Pending invitations retrieved', { invitations }));
});

export const respondToInvitationById = asyncHandler(async (req, res) => {
  const action = req.path.endsWith('/accept') ? 'accept' : 'reject';
  await teamsService.respondToInvitationById({
    invitationId: req.validated.params.invitationId,
    userId: req.auth.userId,
    email: req.auth.user.email,
    action
  });
  res.status(200).json(new ApiResponse(
    action === 'accept' ? 'Invitation accepted successfully' : 'Invitation rejected successfully'
  ));
});

export const listTeamInvitations = asyncHandler(async (req, res) => {
  const invitations = await teamsService.listTeamPendingInvitations(req.teamId);
  res.status(200).json(new ApiResponse('Pending team invitations retrieved', {
    invitations,
    permissions: { role: req.teamMembership.role }
  }));
});

export const revokeInvitation = asyncHandler(async (req, res) => {
  await teamsService.revokeTeamInvitation(
    req.teamId,
    req.validated.params.invitationId,
    req.teamMembership.role
  );
  res.status(200).json(new ApiResponse('Invitation revoked'));
});

export const removeMember = asyncHandler(async (req, res) => {
  await teamsService.removeMember({
    teamId: req.teamId,
    actorRole: req.teamMembership.role,
    targetUserId: req.validated.params.userId
  });
  res.status(200).json(new ApiResponse('Team member removed successfully'));
});

export const updateMemberRole = asyncHandler(async (req, res) => {
  const membership = await teamsService.updateMemberRole({
    teamId: req.teamId,
    actorRole: req.teamMembership.role,
    targetUserId: req.validated.params.userId,
    role: req.validated.body.role
  });
  res.status(200).json(new ApiResponse('Team member role updated', { membership }));
});
