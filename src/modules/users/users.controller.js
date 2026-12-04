import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as usersService from './users.service.js';

export const getMe = asyncHandler(async (req, res) => {
  const user = await usersService.getCurrentUser(req.auth.userId);
  res.status(200).json(new ApiResponse('Current user retrieved', { user }));
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await usersService.updateProfile(req.auth.userId, req.validated.body);
  res.status(200).json(new ApiResponse('Profile updated successfully', { user }));
});

export const getPreferences = asyncHandler(async (req, res) => {
  const preferences = await usersService.getNotificationPreferences(req.auth.userId);
  res.status(200).json(new ApiResponse('Notification preferences retrieved', { preferences }));
});

export const updatePreferences = asyncHandler(async (req, res) => {
  const preferences = await usersService.updateNotificationPreferences(
    req.auth.userId,
    req.validated.body
  );
  res.status(200).json(new ApiResponse('Notification preferences updated', { preferences }));
});

export const getUser = asyncHandler(async (req, res) => {
  const user = await usersService.getUserById(req.auth.userId, req.validated.params.id);
  res.status(200).json(new ApiResponse('User retrieved', { user }));
});

export const getMyTeams = asyncHandler(async (req, res) => {
  const teams = await usersService.getMyTeams(req.auth.userId);
  res.status(200).json(new ApiResponse('Teams retrieved', { teams }));
});

export const getMyAssignedTasks = asyncHandler(async (req, res) => {
  const tasks = await usersService.getMyAssignedTasks(req.auth.userId);
  res.status(200).json(new ApiResponse('Assigned tasks retrieved', { tasks }));
});
